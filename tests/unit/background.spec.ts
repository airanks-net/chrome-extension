import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from '@webext-core/fake-browser';
import type { Browser } from 'wxt/browser';
import type { AirDomainPayload, LookupResult } from '../../utils/types';
import { scoreToBadge } from '../../utils/badge';
import ranked from '../fixtures/payload-ranked.json';

// `wxt/browser`'s `browser` binding is computed once, at module-evaluation time, from
// `globalThis.browser` (see tests/unit/api.spec.ts for the same pattern). It must be installed
// before `entrypoints/background.ts` (which imports `wxt/browser`) is first imported.
// `vi.stubGlobal` keeps this typecheck-clean.
vi.stubGlobal('browser', fakeBrowser);

// background.ts routes lookups through utils/api.ts's swFetchDomain — mock it here so these
// tests exercise only the service worker's own wiring (message routing, badge painting, auto-badge
// permission gating/debounce), not the ETag/cooldown/fetch machinery already covered by api.spec.ts.
vi.mock('../../utils/api', () => ({
  swFetchDomain: vi.fn(),
  swSearch: vi.fn(),
  swLookupMany: vi.fn(),
}));

const { swFetchDomain } = await import('../../utils/api');
const { default: background } = await import('../../entrypoints/background');

const RANKED_DATA = (ranked as { data: AirDomainPayload & { type: string } }).data;

function okResult(overrides: Partial<AirDomainPayload> = {}): LookupResult {
  return {
    state: 'ok',
    data: { ...RANKED_DATA, ...overrides },
    datasetVersion: 'v-cobalt',
    fromCache: false,
  };
}

// `permissions.contains` and `tabs.get` are overloaded (Promise-return vs. callback-return-void)
// in @wxt-dev/browser's types. `vi.spyOn(...).mockResolvedValue(...)` resolves its generic against
// the *last* overload (the void-returning callback form), so a plain spy chain fails to typecheck
// even though the runtime behavior is correct. Assign the mock directly, asserted to the real
// (first, Promise-returning) overload instead of fighting vitest's overload inference.
function mockPermissionsContains(granted: boolean): void {
  fakeBrowser.permissions.contains = (async () => granted) as typeof fakeBrowser.permissions.contains;
}

function mockTabsGet(tab: Browser.tabs.Tab): void {
  fakeBrowser.tabs.get = (async () => tab) as typeof fakeBrowser.tabs.get;
}

describe('background service worker', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.clearAllMocks();
    vi.useRealTimers();
    background.main();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('air:lookup', () => {
    it('routes to swFetchDomain and replies with its LookupResult', async () => {
      const result = okResult();
      vi.mocked(swFetchDomain).mockResolvedValue(result);

      const response = await fakeBrowser.runtime.sendMessage({
        kind: 'air:lookup',
        hostname: 'wirecutter.com',
      });

      expect(swFetchDomain).toHaveBeenCalledWith('wirecutter.com', { bypassCache: false });
      expect(response).toEqual(result);
    });

    it('propagates non-ok LookupResult states verbatim (e.g. rate_limited)', async () => {
      vi.mocked(swFetchDomain).mockResolvedValue({ state: 'rate_limited', retryAfterMs: 30_000 });

      const response = await fakeBrowser.runtime.sendMessage({
        kind: 'air:lookup',
        hostname: 'wirecutter.com',
      });

      expect(response).toEqual({ state: 'rate_limited', retryAfterMs: 30_000 });
    });

    it('replies with an offline LookupResult instead of hanging when swFetchDomain rejects', async () => {
      // e.g. a captive-portal/proxy interstitial 200 with a non-JSON body throws inside
      // utils/api.ts's response.json(). The channel must still get a reply — an unanswered
      // sendMessage() leaves the popup's revalidate() on its loading skeleton forever.
      vi.mocked(swFetchDomain).mockRejectedValue(new SyntaxError('Unexpected token < in JSON'));

      const response = await fakeBrowser.runtime.sendMessage({
        kind: 'air:lookup',
        hostname: 'wirecutter.com',
      });

      expect(response).toEqual({ state: 'offline' });
    });

    it('forwards bypassCache to swFetchDomain', async () => {
      vi.mocked(swFetchDomain).mockResolvedValue(okResult());

      await fakeBrowser.runtime.sendMessage({
        kind: 'air:lookup',
        hostname: 'wirecutter.com',
        bypassCache: true,
      });

      expect(swFetchDomain).toHaveBeenCalledWith('wirecutter.com', { bypassCache: true });
    });
  });

  describe('air:set-badge', () => {
    it('paints badge text + color for the given tab via scoreToBadge', async () => {
      const setBadgeText = vi.spyOn(fakeBrowser.action, 'setBadgeText');
      const setBadgeBackgroundColor = vi.spyOn(fakeBrowser.action, 'setBadgeBackgroundColor');
      const badge = scoreToBadge(9, true);

      await fakeBrowser.runtime.sendMessage({ kind: 'air:set-badge', tabId: 7, score: 9, tracked: true });

      expect(setBadgeText).toHaveBeenCalledWith({ tabId: 7, text: badge.text });
      expect(setBadgeBackgroundColor).toHaveBeenCalledWith({ tabId: 7, color: badge.color });
    });

    it('paints the muted "not ranked yet" dash for an untracked/zero score', async () => {
      const setBadgeText = vi.spyOn(fakeBrowser.action, 'setBadgeText');

      await fakeBrowser.runtime.sendMessage({ kind: 'air:set-badge', tabId: 7, score: 0, tracked: false });

      expect(setBadgeText).toHaveBeenCalledWith({ tabId: 7, text: '–' });
    });
  });

  it('ignores unrelated message kinds (leaves them for other listeners)', async () => {
    const response = await fakeBrowser.runtime.sendMessage({ kind: 'air:something-else' });
    expect(response).toBeUndefined();
    expect(swFetchDomain).not.toHaveBeenCalled();
  });

  describe('auto-badge (opt-in, requires the tabs permission)', () => {
    it('tabs.onActivated looks up and paints the badge, debounced 300ms, when tabs is granted', async () => {
      vi.useFakeTimers();
      mockPermissionsContains(true);
      mockTabsGet({ id: 3, url: 'https://wirecutter.com/reviews' } as Browser.tabs.Tab);
      vi.mocked(swFetchDomain).mockResolvedValue(okResult({ air_score: 9, tracked: true }));
      const setBadgeText = vi.spyOn(fakeBrowser.action, 'setBadgeText');

      await fakeBrowser.tabs.onActivated.trigger({ tabId: 3, windowId: 1 });

      // Still debouncing — no lookup/paint yet.
      await vi.advanceTimersByTimeAsync(299);
      expect(swFetchDomain).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(swFetchDomain).toHaveBeenCalledWith('wirecutter.com');
      expect(setBadgeText).toHaveBeenCalledWith({ tabId: 3, text: '9' });
    });

    it('does nothing on tabs.onActivated when the tabs permission is not granted', async () => {
      vi.useFakeTimers();
      mockPermissionsContains(false);
      const tabsGet = vi.spyOn(fakeBrowser.tabs, 'get');

      await fakeBrowser.tabs.onActivated.trigger({ tabId: 3, windowId: 1 });
      await vi.advanceTimersByTimeAsync(300);

      expect(tabsGet).not.toHaveBeenCalled();
      expect(swFetchDomain).not.toHaveBeenCalled();
    });

    it('tabs.onUpdated reacts only to an actual URL change, debounced 300ms, when tabs is granted', async () => {
      vi.useFakeTimers();
      mockPermissionsContains(true);
      vi.mocked(swFetchDomain).mockResolvedValue(okResult({ air_score: 4, tracked: true }));
      const setBadgeText = vi.spyOn(fakeBrowser.action, 'setBadgeText');

      // Status/title-only update — no url — must not trigger a lookup at all.
      await fakeBrowser.tabs.onUpdated.trigger(
        5,
        { status: 'complete' } as Browser.tabs.OnUpdatedInfo,
        {} as Browser.tabs.Tab,
      );
      await vi.advanceTimersByTimeAsync(300);
      expect(swFetchDomain).not.toHaveBeenCalled();

      await fakeBrowser.tabs.onUpdated.trigger(
        5,
        { url: 'https://wirecutter.com/x' } as Browser.tabs.OnUpdatedInfo,
        {} as Browser.tabs.Tab,
      );
      await vi.advanceTimersByTimeAsync(300);

      expect(swFetchDomain).toHaveBeenCalledWith('wirecutter.com');
      expect(setBadgeText).toHaveBeenCalledWith({ tabId: 5, text: '4' });
    });

    it('does nothing on tabs.onUpdated when the tabs permission is not granted', async () => {
      vi.useFakeTimers();
      mockPermissionsContains(false);

      await fakeBrowser.tabs.onUpdated.trigger(
        5,
        { url: 'https://wirecutter.com/x' } as Browser.tabs.OnUpdatedInfo,
        {} as Browser.tabs.Tab,
      );
      await vi.advanceTimersByTimeAsync(300);

      expect(swFetchDomain).not.toHaveBeenCalled();
    });

    it('re-navigating within the debounce window resets the timer to the latest URL', async () => {
      vi.useFakeTimers();
      mockPermissionsContains(true);
      vi.mocked(swFetchDomain).mockResolvedValue(okResult({ air_score: 9, tracked: true }));

      await fakeBrowser.tabs.onUpdated.trigger(
        5,
        { url: 'https://wirecutter.com/first' } as Browser.tabs.OnUpdatedInfo,
        {} as Browser.tabs.Tab,
      );
      await vi.advanceTimersByTimeAsync(150);
      await fakeBrowser.tabs.onUpdated.trigger(
        5,
        { url: 'https://airanks.net/second' } as Browser.tabs.OnUpdatedInfo,
        {} as Browser.tabs.Tab,
      );
      await vi.advanceTimersByTimeAsync(300);

      expect(swFetchDomain).toHaveBeenCalledTimes(1);
      expect(swFetchDomain).toHaveBeenCalledWith('airanks.net');
    });

    it('clears a stale badge when the lookup comes back non-ok (e.g. offline)', async () => {
      // A tab painted "9" for wirecutter.com that navigates to a host whose lookup fails must
      // not keep showing "9" for the new page — a lying badge.
      vi.useFakeTimers();
      mockPermissionsContains(true);
      vi.mocked(swFetchDomain).mockResolvedValue({ state: 'offline' });
      const setBadgeText = vi.spyOn(fakeBrowser.action, 'setBadgeText');

      await fakeBrowser.tabs.onUpdated.trigger(
        5,
        { url: 'https://wirecutter.com/x' } as Browser.tabs.OnUpdatedInfo,
        {} as Browser.tabs.Tab,
      );
      await vi.advanceTimersByTimeAsync(300);

      expect(setBadgeText).toHaveBeenCalledWith({ tabId: 5, text: '' });
    });

    it('clears the badge for an unsupported URL (chrome://, IP, localhost) without calling swFetchDomain', async () => {
      vi.useFakeTimers();
      mockPermissionsContains(true);
      const setBadgeText = vi.spyOn(fakeBrowser.action, 'setBadgeText');

      await fakeBrowser.tabs.onUpdated.trigger(
        5,
        { url: 'chrome://extensions' } as Browser.tabs.OnUpdatedInfo,
        {} as Browser.tabs.Tab,
      );
      await vi.advanceTimersByTimeAsync(300);

      expect(swFetchDomain).not.toHaveBeenCalled();
      expect(setBadgeText).toHaveBeenCalledWith({ tabId: 5, text: '' });
    });

    it('does not leave an unhandled rejection when swFetchDomain rejects during auto-badge', async () => {
      vi.useFakeTimers();
      mockPermissionsContains(true);
      vi.mocked(swFetchDomain).mockRejectedValue(new Error('boom'));
      const unhandled = vi.fn();
      process.once('unhandledRejection', unhandled);

      await fakeBrowser.tabs.onUpdated.trigger(
        5,
        { url: 'https://wirecutter.com/x' } as Browser.tabs.OnUpdatedInfo,
        {} as Browser.tabs.Tab,
      );
      await vi.advanceTimersByTimeAsync(300);
      // Flush microtasks so a swallowed vs. unhandled rejection has time to surface.
      await Promise.resolve();

      expect(unhandled).not.toHaveBeenCalled();
      process.removeListener('unhandledRejection', unhandled);
    });
  });
});
