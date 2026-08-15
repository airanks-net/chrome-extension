// SERVICE WORKER context only — the only place fetches to airanks.net are allowed
// (Global Constraints: popup/content-script fetches are CORS-blocked). ETag-cached via
// chrome.storage.session, 429 cooldown, 10s timeout.
import { browser } from 'wxt/browser';
import { normalizeHostname } from './hostname';
import { recordLookup } from './history';
import type { AirDomainPayload, LookupResult } from './types';

export const DEFAULT_API_BASE = 'https://airanks.net/api/v1';
const FETCH_TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_AFTER_MS = 30_000;
const COOLDOWN_KEY = 'air:cooldown';

const etagKey = (hostname: string) => `air:etag:${hostname}`;
// Exported: the popup (Task 7) reads the same chrome.storage.session envelope this module
// writes, to paint instantly from cache before its air:lookup round-trip resolves. A single
// source of truth here means a key-format change can't silently desync the two.
export const dataKey = (hostname: string) => `air:data:${hostname}`;

interface StoredEnvelope {
  data: AirDomainPayload;
  datasetVersion: string | null;
}

export async function invalidateDomainCache(hostname: string): Promise<void> {
  const normalized = normalizeHostname(hostname);
  if (!normalized) return;
  await browser.storage.session.remove([etagKey(normalized), dataKey(normalized)]);
}

export async function swFetchDomain(
  hostname: string,
  opts: { bypassCache?: boolean } = {},
): Promise<LookupResult> {
  const normalized = normalizeHostname(hostname);
  if (!normalized) return { state: 'unsupported' };

  if (opts.bypassCache) {
    await invalidateDomainCache(normalized);
  }

  const cooldown = await browser.storage.session.get(COOLDOWN_KEY);
  const cooldownUntil = cooldown[COOLDOWN_KEY] as number | undefined;
  if (typeof cooldownUntil === 'number' && cooldownUntil > Date.now()) {
    return { state: 'rate_limited', retryAfterMs: cooldownUntil - Date.now() };
  }

  const base = import.meta.env.WXT_API_BASE || DEFAULT_API_BASE;

  const eKey = etagKey(normalized);
  const dKey = dataKey(normalized);
  const stored = await browser.storage.session.get([eKey, dKey]);
  const storedEtag = stored[eKey] as string | undefined;
  const storedBody = stored[dKey] as StoredEnvelope | undefined;

  const url = `${base}/domains/${normalized}`;

  const doFetch = async (headers: Record<string, string>): Promise<Response | null> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      return await fetch(url, { headers, signal: controller.signal });
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  };

  const conditionalHeaders: Record<string, string> = {};
  if (storedEtag) conditionalHeaders['If-None-Match'] = storedEtag;

  let response = await doFetch(conditionalHeaders);
  if (!response) return { state: 'offline' };

  if (response.status === 304) {
    if (storedBody) {
      await recordLookup({
        hostname: storedBody.data.hostname,
        score: storedBody.data.air_score,
        tracked: storedBody.data.tracked,
      });
      return { state: 'ok', data: storedBody.data, datasetVersion: storedBody.datasetVersion, fromCache: true };
    }
    // ETag survived but the body didn't (e.g. session storage was cleared without the ETag
    // being evicted) — retry once without If-None-Match instead of treating a healthy 304 as
    // an outage.
    response = await doFetch({});
    if (!response) return { state: 'offline' };
  }

  if (response.status === 429) {
    const retryAfterHeader = response.headers.get('Retry-After');
    const parsedRetryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : NaN;
    const retryAfterMs = Number.isFinite(parsedRetryAfterMs) ? parsedRetryAfterMs : DEFAULT_RETRY_AFTER_MS;
    await browser.storage.session.set({ [COOLDOWN_KEY]: Date.now() + retryAfterMs });
    return { state: 'rate_limited', retryAfterMs };
  }

  if (!response.ok) {
    if (response.status === 403) {
      // DomainController::blockedResponse() shape: {"error": {"code": ..., "message": ...}}
      // (ApiEnvelope::error). Surface it as its own state instead of the generic 'offline' tile.
      const body = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      return { state: 'blocked', message: body?.error?.message ?? 'This domain is blocked.' };
    }
    return { state: 'offline' };
  }

  const json = (await response.json()) as { data: AirDomainPayload; meta?: { dataset_version?: string } };
  const data = json.data;
  const datasetVersion = json.meta?.dataset_version ?? null;
  const etag = response.headers.get('ETag');

  const toStore: Record<string, unknown> = { [dKey]: { data, datasetVersion } satisfies StoredEnvelope };
  if (etag) toStore[eKey] = etag;
  try {
    await browser.storage.session.set(toStore);
  } catch {
    // Caching is best-effort — a full quota must not turn a successful lookup into an error.
  }

  await recordLookup({ hostname: data.hostname, score: data.air_score, tracked: data.tracked });

  return { state: 'ok', data, datasetVersion, fromCache: false };
}

export interface SearchHit {
  type: 'domain' | 'brand' | 'phrase';
  air_score: number;
  hostname?: string;
  id?: number;
  name?: string;
  slug?: string;
  text?: string;
}

export interface SearchPayload {
  domains: SearchHit[];
  brands: SearchHit[];
  phrases: SearchHit[];
}

export async function swSearch(q: string): Promise<SearchPayload | null> {
  const query = q.trim();
  if (query.length < 2) return { domains: [], brands: [], phrases: [] };

  const base = import.meta.env.WXT_API_BASE || DEFAULT_API_BASE;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(`${base}/search?q=${encodeURIComponent(query)}`, {
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { data: SearchPayload };
    return json.data;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

const COMPARE_MAX = 10;

export async function swLookupMany(rawHosts: string[]): Promise<Record<string, AirDomainPayload | null>> {
  const hostnames = rawHosts.slice(0, COMPARE_MAX);
  if (hostnames.length === 0) return {};

  const base = import.meta.env.WXT_API_BASE || DEFAULT_API_BASE;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(`${base}/domains/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ hostnames }),
      signal: controller.signal,
    });
    if (!response.ok) return {};
    const json = (await response.json()) as { data: Record<string, AirDomainPayload | null> };
    return json.data ?? {};
  } catch {
    return {};
  } finally {
    clearTimeout(timeout);
  }
}
