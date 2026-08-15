import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { fakeBrowser } from '@webext-core/fake-browser';
import type { AirDomainPayload, LookupResult } from '../../utils/types';
import rankedFixture from '../fixtures/payload-ranked.json';
import pendingFixture from '../fixtures/payload-pending.json';

// `wxt/browser`'s `browser` binding is computed once, at module-evaluation time, from
// `globalThis.browser` (see utils/api.ts's spec for the same pattern).
// It must be installed before `App.vue` (which imports `wxt/browser`) is first imported.
vi.stubGlobal('browser', fakeBrowser);

const { default: App } = await import('../../entrypoints/popup/App.vue');

const RANKED = rankedFixture.data as AirDomainPayload;
const PENDING = pendingFixture.data as AirDomainPayload;

// Chrome's `tabs.query`/`tabs.sendMessage`/`permissions.*` types carry a legacy
// callback overload; TS's generic inference over overloaded signatures picks that
// (`void`-returning) one, so `vi.spyOn(...).mockResolvedValue(...)` fails to typecheck
// against the real promise-returning overload. Cast the mock through `unknown` once here
// rather than fighting the overload at every call site below.
type AsyncMock<T> = { mockResolvedValue: (v: T) => void; mockRejectedValue: (v: unknown) => void };
function asAsyncMock<T>(spy: ReturnType<typeof vi.spyOn>): AsyncMock<T> {
  return spy as unknown as AsyncMock<T>;
}

function mockTab(url: string, id = 7) {
  asAsyncMock<unknown[]>(vi.spyOn(fakeBrowser.tabs, 'query')).mockResolvedValue([{ id, url }]);
}

// fakeBrowser (from @webext-core/fake-browser) doesn't implement scripting.executeScript —
// App.vue's fetchPageJsonLd calls it directly, so it's mocked here on the shared browser object.
function mockPageJsonLd(result: { types: string[] } | 'reject' = { types: [] }) {
  const spy = vi.spyOn(fakeBrowser.scripting, 'executeScript');
  const mock = asAsyncMock<Array<{ result: string[] }>>(spy);
  if (result === 'reject') mock.mockRejectedValue(new Error('Cannot access a chrome:// URL'));
  else mock.mockResolvedValue([{ result: result.types }]);
  return spy;
}

/** Mocks runtime.sendMessage for both air:lookup (resolves `lookupResult`) and air:set-badge (resolves undefined). */
function mockRuntime(lookupResult: LookupResult | Promise<LookupResult>) {
  return vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(async (message: unknown) => {
    const kind = (message as { kind?: string }).kind;
    if (kind === 'air:lookup') return lookupResult;
    return undefined;
  });
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    media: '',
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('App', () => {
  it('paints instantly from the session cache, then updates once air:lookup resolves', async () => {
    mockTab('https://wirecutter.com/reviews');
    mockPageJsonLd();
    await fakeBrowser.storage.session.set({
      'air:data:wirecutter.com': { data: { ...RANKED, air_score: 4 }, datasetVersion: 'v-cobalt' },
    });

    let resolveLookup!: (r: LookupResult) => void;
    const deferred = new Promise<LookupResult>((resolve) => {
      resolveLookup = resolve;
    });
    mockRuntime(deferred);

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.text()).toContain('4 / 10');

    resolveLookup({ state: 'ok', data: RANKED, datasetVersion: 'v-cobalt', fromCache: false });
    await flushPromises();

    expect(wrapper.text()).toContain('9 / 10');
  });

  it('ok: renders all four zones, paints the badge, and fetches this page\'s JSON-LD', async () => {
    mockTab('https://wirecutter.com/reviews', 42);
    mockPageJsonLd({ types: ['Review'] });
    const sendMessageSpy = mockRuntime({ state: 'ok', data: RANKED, datasetVersion: 'v-cobalt', fromCache: false });

    const wrapper = mount(App);
    await flushPromises();

    // Zone 1: logo.
    expect(wrapper.find('.air-logo').exists()).toBe(true);
    // Zone 2: gauge.
    expect(wrapper.text()).toContain('9 / 10');
    // Zone 3: file report trigger.
    expect(wrapper.find('[data-testid="file-report-trigger"]').exists()).toBe(true);
    // Zone 4: counts.
    expect(wrapper.find('[data-testid="phrases-link"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('87');

    expect(sendMessageSpy).toHaveBeenCalledWith({
      kind: 'air:set-badge',
      tabId: 42,
      score: RANKED.air_score,
      tracked: RANKED.tracked,
    });
    expect(fakeBrowser.scripting.executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 42 } }),
    );
  });

  it('ok: a page executeScript can\'t inject into (chrome:// tab, PDF, Web Store) resolves pageJsonLdTypes to [] without crashing', async () => {
    mockTab('https://wirecutter.com/reviews', 5);
    mockPageJsonLd('reject');
    mockRuntime({ state: 'ok', data: RANKED, datasetVersion: 'v-cobalt', fromCache: false });

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.exists()).toBe(true);
    expect(wrapper.text()).toContain('9 / 10');
  });

  it('pending: re-polls every 5s up to 6 times, then stops quietly', async () => {
    vi.useFakeTimers();
    mockTab('https://freshly-hydrating.example/');
    mockPageJsonLd();
    const sendMessageSpy = mockRuntime({ state: 'ok', data: PENDING, datasetVersion: 'v-cobalt', fromCache: false });

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.text()).toContain('measuring…');

    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(5_000);
    }

    const lookupCalls = sendMessageSpy.mock.calls.filter(
      ([msg]) => (msg as { kind?: string }).kind === 'air:lookup',
    );
    expect(lookupCalls.length).toBe(7); // 1 initial + 6 re-polls

    // No further re-polls once exhausted.
    await vi.advanceTimersByTimeAsync(5_000);
    const lookupCallsAfter = sendMessageSpy.mock.calls.filter(
      ([msg]) => (msg as { kind?: string }).kind === 'air:lookup',
    );
    expect(lookupCallsAfter.length).toBe(7);
  });

  it('rate_limited: keeps cached zone values with no extra banner row', async () => {
    mockTab('https://wirecutter.com/reviews');
    mockPageJsonLd();
    await fakeBrowser.storage.session.set({
      'air:data:wirecutter.com': { data: RANKED, datasetVersion: 'v-cobalt' },
    });
    mockRuntime({ state: 'rate_limited', retryAfterMs: 30_000 });

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.find('[data-testid="cooling-banner"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('9 / 10');
  });

  it('rate_limited with no cached data: shows a quiet cooling tile, not fabricated zone values', async () => {
    mockTab('https://never-seen.example/');
    mockPageJsonLd();
    mockRuntime({ state: 'rate_limited', retryAfterMs: 30_000 });

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.find('[data-testid="cooling-tile"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="file-report-trigger"]').exists()).toBe(false);
    // The bug this guards against: a lying "not ranked yet" gauge next to a "measuring…"
    // file report for a domain that was never actually fetched.
    expect(wrapper.text()).not.toContain('not ranked yet');
    expect(wrapper.text()).not.toContain('measuring');
  });

  it('offline with a cache hit: keeps cached values (not an error tile)', async () => {
    mockTab('https://wirecutter.com/reviews');
    mockPageJsonLd();
    await fakeBrowser.storage.session.set({
      'air:data:wirecutter.com': { data: RANKED, datasetVersion: 'v-cobalt' },
    });
    mockRuntime({ state: 'offline' });

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.find('[data-testid="offline-tile"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('9 / 10');
  });

  it('offline with no cache: shows a quiet error tile instead of a blank popup', async () => {
    mockTab('https://never-seen.example/');
    mockPageJsonLd();
    mockRuntime({ state: 'offline' });

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.find('[data-testid="offline-tile"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="file-report-trigger"]').exists()).toBe(false);
  });

  it('a rejected air:lookup (SW reinstall/crash) resolves instead of hanging on the loading skeleton forever', async () => {
    mockTab('https://never-seen.example/');
    mockPageJsonLd();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockRejectedValue(
      new Error('Could not establish connection. Receiving end does not exist.'),
    );

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.find('[data-testid="loading-skeleton"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="offline-tile"]').exists()).toBe(true);
  });

  it('unsupported: shows a quiet "nothing to rank here" tile and never calls the API or scripting', async () => {
    mockTab('chrome://extensions');
    const runtimeSpy = mockRuntime({ state: 'unsupported' });
    const executeScriptSpy = vi.spyOn(fakeBrowser.scripting, 'executeScript');

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.find('[data-testid="unsupported-tile"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('nothing to rank here');
    expect(runtimeSpy).not.toHaveBeenCalled();
    expect(executeScriptSpy).not.toHaveBeenCalled();
  });

  it('renders only the single bar row — no footer, status rows, or settings chrome', async () => {
    mockTab('https://wirecutter.com/reviews');
    mockPageJsonLd();
    mockRuntime({ state: 'ok', data: RANKED, datasetVersion: 'v-cobalt', fromCache: false });

    const wrapper = mount(App);
    await flushPromises();

    expect(wrapper.find('[data-testid="footer"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="settings"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="stale-dot"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="check-back-soon"]').exists()).toBe(false);
  });
});
