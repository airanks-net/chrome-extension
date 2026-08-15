// Service worker: message router (§2 runtime messages), badge painter, opt-in auto-badge.
// No module-level mutable state that matters across SW restarts (Global Constraints) — the
// lookup/ETag cache lives in chrome.storage.session via utils/api.ts. `debounceTimers` below is
// the one exception: it only smooths rapid tab events within a single live worker instance, so
// losing it on a restart just means the next event isn't debounced against a prior one — harmless.
import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import type { Browser } from 'wxt/browser';
import { swFetchDomain, swLookupMany, swSearch, type SearchHit } from '../utils/api';
import { scoreToBadge } from '../utils/badge';
import { normalizeHostname } from '../utils/hostname';
import type { LookupResult } from '../utils/types';

const AUTO_BADGE_DEBOUNCE_MS = 300;

async function paintBadge(tabId: number, score: number, tracked: boolean): Promise<void> {
  const { text, color } = scoreToBadge(score, tracked);
  await browser.action.setBadgeText({ tabId, text });
  await browser.action.setBadgeBackgroundColor({ tabId, color });
}

async function clearBadge(tabId: number): Promise<void> {
  await browser.action.setBadgeText({ tabId, text: '' });
}

async function hasTabsPermission(): Promise<boolean> {
  try {
    return await browser.permissions.contains({ permissions: ['tabs'] });
  } catch {
    // Older browsers / disabled permissions API — treat as not granted rather than throw.
    return false;
  }
}

async function autoBadgeForTab(tabId: number, url: string | undefined): Promise<void> {
  const hostname = url ? normalizeHostname(url) : null;
  if (!hostname) {
    await clearBadge(tabId);
    return;
  }
  const result = await swFetchDomain(hostname);
  if (result.state === 'ok') {
    await paintBadge(tabId, result.data.air_score, result.data.tracked);
  } else {
    // rate_limited/offline/unsupported — a stale badge from the previous page would be a lie.
    await clearBadge(tabId);
  }
}

export default defineBackground(() => {
  const debounceTimers = new Map<number, ReturnType<typeof setTimeout>>();

  // First-run onboarding: open the guided walkthrough once, on fresh install only (never on
  // update — that would reopen it on every version bump). It explains how to switch on the
  // opt-in `tabs` permission, which the page itself cannot grant (that grant must come from a
  // user gesture inside the extension's Options — see entrypoints/options/App.vue).
  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
      void browser.tabs.create({ url: 'https://airanks.net/toolbar-start' });
    }
  });

  function scheduleAutoBadge(tabId: number, url: string | undefined): void {
    const existing = debounceTimers.get(tabId);
    if (existing) clearTimeout(existing);
    debounceTimers.set(
      tabId,
      setTimeout(() => {
        debounceTimers.delete(tabId);
        // Tab can close mid-debounce or mid-fetch — swallow, don't leave an unhandled rejection
        // in the service worker over a routine tab close.
        autoBadgeForTab(tabId, url).catch(() => {});
      }, AUTO_BADGE_DEBOUNCE_MS),
    );
  }

  // Message listener registered synchronously at the top of main() (MV3 rule: must be wired
  // before the first tick so Chrome can redeliver events after a service-worker wake).
  browser.runtime.onMessage.addListener(
    (message: unknown, _sender, sendResponse: (response?: unknown) => void) => {
      const kind = (message as { kind?: string } | null)?.kind;

      if (kind === 'air:lookup') {
        const { hostname, bypassCache } = message as { hostname: string; bypassCache?: boolean };
        swFetchDomain(hostname, { bypassCache: Boolean(bypassCache) })
          .then(sendResponse)
          .catch(() => sendResponse({ state: 'offline' } satisfies LookupResult));
        return true;
      }

      if (kind === 'air:search') {
        const { q } = message as { q: string };
        swSearch(q)
          .then(sendResponse)
          .catch(() => sendResponse(null));
        return true;
      }

      if (kind === 'air:lookup-many') {
        const { hostnames } = message as { hostnames: string[] };
        swLookupMany(hostnames ?? [])
          .then(sendResponse)
          .catch(() => sendResponse({}));
        return true;
      }

      if (kind === 'air:set-badge') {
        const { tabId, score, tracked } = message as { tabId: number; score: number; tracked: boolean };
        paintBadge(tabId, score, tracked)
          .then(() => sendResponse())
          // e.g. "No tab with id: N" for a tab closed mid-paint — still reply, don't dangle the channel.
          .catch(() => sendResponse());
        return true;
      }

      return undefined; // not ours — leave it for other listeners
    },
  );

  try {
    if (browser.omnibox) {
      browser.omnibox.setDefaultSuggestion?.({ description: 'Search AIR ranks — domains, brands, phrases' });
      const suggestFromHits = (hits: SearchHit[]): Browser.omnibox.SuggestResult[] =>
        hits.slice(0, 6).map((hit) => {
          if (hit.type === 'domain' && hit.hostname) {
            return { content: `https://airanks.net/d/${hit.hostname}`, description: `${hit.hostname} — ${hit.air_score}/10` };
          }
          if (hit.type === 'phrase' && hit.slug) {
            return { content: `https://airanks.net/r/${hit.slug}`, description: `${hit.text ?? hit.slug} — ${hit.air_score}/10` };
          }
          return {
            content: `https://airanks.net/?q=${encodeURIComponent(hit.name ?? '')}`,
            description: `${hit.name ?? 'brand'} — ${hit.air_score}/10`,
          };
        });

      browser.omnibox.onInputChanged.addListener((text, suggest) => {
        void swSearch(text).then((payload) => {
          if (!payload) {
            suggest([]);
            return;
          }
          suggest(suggestFromHits([...payload.domains, ...payload.brands, ...payload.phrases]));
        });
      });

      browser.omnibox.onInputEntered.addListener((text, disposition) => {
        const asUrl = text.startsWith('http') ? text : null;
        const host = asUrl ? null : normalizeHostname(text);
        const url = asUrl ?? (host ? `https://airanks.net/d/${host}` : 'https://airanks.net/');
        if (disposition === 'currentTab') {
          void browser.tabs.update({ url });
          return;
        }
        void browser.tabs.create({ url, active: disposition !== 'newBackgroundTab' });
      });
    }
  } catch {
    // fake-browser stubs omnibox with unimplemented addListener.
  }
  browser.tabs.onActivated.addListener(async (activeInfo: Browser.tabs.OnActivatedInfo) => {
    if (!(await hasTabsPermission())) return; // opt-in only — no-op until the user grants `tabs`
    try {
      const tab = await browser.tabs.get(activeInfo.tabId);
      scheduleAutoBadge(activeInfo.tabId, tab.url);
    } catch {
      // Tab closed between activation and this read — nothing to badge.
    }
  });

  browser.tabs.onUpdated.addListener(async (tabId: number, changeInfo: Browser.tabs.OnUpdatedInfo) => {
    if (!changeInfo.url) return; // URL-changed only — ignore status/title/favicon-only updates
    if (!(await hasTabsPermission())) return;
    scheduleAutoBadge(tabId, changeInfo.url);
  });
});
