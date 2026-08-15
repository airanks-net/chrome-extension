import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from '@webext-core/fake-browser';

// `wxt/browser`'s `browser` binding is computed once, at module-evaluation time, from
// `globalThis.browser`. It must be installed before `utils/api.ts` (which imports
// `wxt/browser`) is first imported.
// `vi.stubGlobal` (rather than a direct `globalThis.browser =` assignment) keeps this typecheck-clean:
// `globalThis` has no `browser` property until WXT's generated `.wxt/types` augments it in a real build.
vi.stubGlobal('browser', fakeBrowser);

const { swFetchDomain, swLookupMany, swSearch } = await import('../../utils/api');

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (key: string) => headers[key] ?? null },
    json: async () => body,
  } as unknown as Response;
}

const RANKED_BODY = {
  data: {
    type: 'domain',
    hostname: 'wirecutter.com',
    tracked: true,
    air_score: 9,
    percentile: 0.9231,
    occurrences: 412,
    phrases_count: 87,
    brands_count: 143,
    summary: null,
    summary_generated_at: null,
    ai_files: { status: 'pending' },
    scores_computed_at: null,
  },
  meta: { dataset_version: 'v-cobalt' },
};

describe('swFetchDomain', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('returns unsupported for an invalid hostname without touching the network', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await swFetchDomain('chrome://extensions');

    expect(result).toEqual({ state: 'unsupported' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('200 caches the ETag + body in chrome.storage.session and returns fromCache:false', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(200, RANKED_BODY, { ETag: 'W/"abc123"' })),
    );

    const result = await swFetchDomain('wirecutter.com');

    expect(result).toEqual({
      state: 'ok',
      data: RANKED_BODY.data,
      datasetVersion: 'v-cobalt',
      fromCache: false,
    });

    const stored = await fakeBrowser.storage.session.get([
      'air:etag:wirecutter.com',
      'air:data:wirecutter.com',
    ]);
    expect(stored['air:etag:wirecutter.com']).toBe('W/"abc123"');
    expect(stored['air:data:wirecutter.com']).toEqual({
      data: RANKED_BODY.data,
      datasetVersion: 'v-cobalt',
    });
  });

  it('sends If-None-Match on the second call and returns the cached body on 304', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, RANKED_BODY, { ETag: 'W/"abc123"' }))
      .mockResolvedValueOnce(jsonResponse(304, null));
    vi.stubGlobal('fetch', fetchMock);

    await swFetchDomain('wirecutter.com');
    const result = await swFetchDomain('wirecutter.com');

    expect(result).toEqual({
      state: 'ok',
      data: RANKED_BODY.data,
      datasetVersion: 'v-cobalt',
      fromCache: true,
    });

    const secondCallInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect((secondCallInit.headers as Record<string, string>)['If-None-Match']).toBe('W/"abc123"');
  });

  it('429 with Retry-After returns rate_limited and stores a cooldown that short-circuits later calls', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(429, null, { 'Retry-After': '30' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await swFetchDomain('wirecutter.com');
    expect(result).toEqual({ state: 'rate_limited', retryAfterMs: 30_000 });

    const cooldownStore = await fakeBrowser.storage.session.get('air:cooldown');
    expect(typeof cooldownStore['air:cooldown']).toBe('number');

    // A second call before the cooldown expires must short-circuit — no second fetch.
    const secondResult = await swFetchDomain('wirecutter.com');
    expect(secondResult.state).toBe('rate_limited');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a network rejection returns offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const result = await swFetchDomain('wirecutter.com');

    expect(result).toEqual({ state: 'offline' });
  });

  it('aborts and returns offline after a 10s hang', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      }),
    );

    const pending = swFetchDomain('wirecutter.com');
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(pending).resolves.toEqual({ state: 'offline' });
  });

  it('defaults to the airanks.net API base', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, RANKED_BODY));
    vi.stubGlobal('fetch', fetchMock);

    await swFetchDomain('wirecutter.com');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://airanks.net/api/v1/domains/wirecutter.com');
  });

  it('bypassCache omits If-None-Match even when an ETag is stored', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, RANKED_BODY, { ETag: 'W/"abc123"' }))
      .mockResolvedValueOnce(jsonResponse(200, RANKED_BODY, { ETag: 'W/"fresh"' }));
    vi.stubGlobal('fetch', fetchMock);

    await swFetchDomain('wirecutter.com');
    await swFetchDomain('wirecutter.com', { bypassCache: true });

    const refreshInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect((refreshInit.headers as Record<string, string>)['If-None-Match']).toBeUndefined();
  });

  it('records a local history entry on a successful fetch', async () => {
    const { listHistory } = await import('../../utils/history');
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, RANKED_BODY));
    vi.stubGlobal('fetch', fetchMock);

    await swFetchDomain('wirecutter.com');

    const history = await listHistory();
    expect(history[0]?.hostname).toBe('wirecutter.com');
    expect(history[0]?.score).toBe(9);
  });

  it('normalizes a full URL to a bare hostname before it ever reaches fetch', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, RANKED_BODY));
    vi.stubGlobal('fetch', fetchMock);

    await swFetchDomain('https://www.WireCutter.com/reviews?x=1');

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://airanks.net/api/v1/domains/wirecutter.com');
  });

  it('a non-numeric Retry-After (HTTP-date form) falls back to the default cooldown instead of NaN', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(429, null, { 'Retry-After': 'Wed, 12 Aug 2026 00:00:00 GMT' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await swFetchDomain('wirecutter.com');
    expect(result).toEqual({ state: 'rate_limited', retryAfterMs: 30_000 });

    const cooldownStore = await fakeBrowser.storage.session.get('air:cooldown');
    expect(Number.isFinite(cooldownStore['air:cooldown'])).toBe(true);
  });

  it('a 304 with no cached body (ETag survived, body evicted) retries once without If-None-Match', async () => {
    // Prime the ETag only — no cached body under air:data:wirecutter.com.
    await fakeBrowser.storage.session.set({ 'air:etag:wirecutter.com': 'W/"stale"' });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(304, null))
      .mockResolvedValueOnce(jsonResponse(200, RANKED_BODY, { ETag: 'W/"fresh"' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await swFetchDomain('wirecutter.com');

    expect(result).toEqual({
      state: 'ok',
      data: RANKED_BODY.data,
      datasetVersion: 'v-cobalt',
      fromCache: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retryInit = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect((retryInit.headers as Record<string, string>)['If-None-Match']).toBeUndefined();
  });

  it('a non-2xx, non-304, non-429 response (e.g. 500) returns offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(500, null)));

    const result = await swFetchDomain('wirecutter.com');

    expect(result).toEqual({ state: 'offline' });
  });

  it('swLookupMany POSTs at most 10 hostnames to /domains/lookup', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(200, { data: { 'rtings.com': RANKED_BODY.data } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await swLookupMany(['rtings.com', 'https://www.example.com']);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://airanks.net/api/v1/domains/lookup');
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ hostnames: ['rtings.com', 'https://www.example.com'] });
    expect(result['rtings.com']?.hostname).toBe('wirecutter.com');
  });

  it('swSearch returns empty buckets for a too-short query without fetching', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(swSearch('x')).resolves.toEqual({ domains: [], brands: [], phrases: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
