// Playwright fixtures for loading the built unpacked MV3 extension per
// research/tooling.md §4: launchPersistentContext + --load-extension, extension ID
// read off the service worker URL (context.serviceWorkers(), not backgroundPages()).
import { test as base, chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const EXTENSION_PATH = path.resolve(__dirname, '../../.output/chrome-mv3');

export const test = base.extend<{
  context: BrowserContext;
  extensionId: string;
  worker: Worker;
}>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      // MV3 extensions cannot load in Chromium's headless mode (research/tooling.md
      // §"CI Considerations") — always headed; CI wraps this in xvfb-run.
      headless: false,
      args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
    });
    await use(context);
    await context.close();
  },
  worker: async ({ context }, use) => {
    let worker = context.serviceWorkers()[0];
    if (!worker) worker = await context.waitForEvent('serviceworker');
    await use(worker);
  },
  extensionId: async ({ worker }, use) => {
    await use(new URL(worker.url()).host);
  },
});

export const expect = test.expect;

/**
 * Open a tab through the extension's own service worker (`chrome.tabs.create`)
 * rather than `context.newPage()`.
 *
 * Why: `context.newPage()` immediately becomes Chrome's active tab, which is fine
 * for the content page but wrong for the popup — and more importantly, reading
 * `tab.url` from `chrome.tabs.query()` (what App.vue's init() does) requires either
 * a real user-gesture activeTab grant (which automation cannot produce) or a
 * `host_permissions` match. Our manifest is locked to `https://airanks.net/*`
 * (Global Constraints), so the "current site" the popup inspects in these tests
 * must itself be an airanks.net URL — routed/mocked below, never the real prod
 * site — for `tab.url` to be visible at all. Creating tabs via the SW's own
 * `chrome.tabs.create` also hands back the real numeric tabId directly, which the
 * badge assertions need.
 */
export async function createTab(
  context: BrowserContext,
  worker: Worker,
  url: string,
  active: boolean,
): Promise<{ page: Page; tabId: number }> {
  const pagePromise = context.waitForEvent('page');
  const tabId = await worker.evaluate(async (props: { url: string; active: boolean }) => {
    const tab = await chrome.tabs.create(props);
    return tab.id ?? -1;
  }, { url, active });
  const page = await pagePromise;
  await page.waitForLoadState();
  return { page, tabId };
}
