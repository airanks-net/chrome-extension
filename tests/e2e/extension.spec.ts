// Task 9: end-to-end tests against the real, unpacked `.output/chrome-mv3` build
// (npm run build must have produced it — see README's test matrix). The API is mocked at
// the network layer via context.route(); nothing here calls the real airanks.net.
//
// Deviation from the plan's "open a real page (data: or local server)": the manifest's
// host_permissions is locked to `https://airanks.net/*` only (Global Constraints), and
// `chrome.tabs.query()` only reveals a tab's `url` to the extension when that tab matches
// host_permissions or the user granted activeTab via a real click gesture — something
// Playwright automation cannot produce (verified empirically; see tests/e2e/fixtures.ts).
// A `data:` or `localhost` page would make App.vue's own tab lookup resolve to
// `unsupported` every time, which isn't what these tests are trying to exercise. So the
// "current site" tab here is an airanks.net URL — routed and fully mocked, never real prod
// traffic — which is the only origin our locked permission model can actually read
// without a gesture. The assertions (gauge value, file-report hrefs, counts, badge,
// cache behavior, cooling-down UI) are exactly what the plan specifies.
import type { BrowserContext } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTab, expect, test } from './fixtures';

// Plain readFileSync + JSON.parse rather than a JSON import — Playwright's test loader runs
// under strict Node ESM here, which requires an import attribute for `.json` imports; a
// runtime read sidesteps that without adding syntax the rest of the codebase doesn't use.
const rankedFixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../fixtures/payload-ranked.json', import.meta.url)), 'utf-8'),
);

const API_PATTERN = 'https://airanks.net/api/v1/domains/**';
const PAGE_URL = 'https://airanks.net/e2e/current-site';

function mockCurrentSitePage(context: BrowserContext) {
  return context.route(PAGE_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>e2e fixture page</title>' }),
  );
}

test.describe('AIR toolbar popup — built extension, mocked API', () => {
  test('ranked domain: gauge meter, file report row, linked counts, badge', async ({ context, worker, extensionId }) => {
    let dataResponses = 0;
    const etag = 'W/"e2e-ranked"';
    await context.route(API_PATTERN, async (route) => {
      dataResponses += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { ETag: etag },
        body: JSON.stringify(rankedFixture),
      });
    });
    await mockCurrentSitePage(context);

    const { tabId } = await createTab(context, worker, PAGE_URL, true);
    const { page: popup } = await createTab(context, worker, `chrome-extension://${extensionId}/popup.html`, false);

    // Gauge: role="meter", aria-valuenow=9, visible "9 / 10".
    const gauge = popup.getByRole('meter', { name: 'AIR rank 9 of 10' });
    await expect(gauge).toHaveAttribute('aria-valuenow', '9');
    await expect(popup.locator('.air-gauge__value')).toContainText('9');
    await expect(popup.locator('.air-gauge__value')).toContainText('/ 10');

    // File Report opens; the llms.txt row links to the right file on the current host.
    await popup.getByTestId('file-report-trigger').click();
    await expect(popup.getByTestId('file-report-panel')).toBeVisible();
    const llmsRow = popup.locator('[data-testid="file-row"][data-file-label="llms.txt"]');
    await expect(llmsRow).toHaveAttribute('href', 'https://airanks.net/llms.txt');

    // Linked phrase/brand counts.
    await expect(popup.getByTestId('phrases-link')).toHaveAttribute(
      'href',
      'https://airanks.net/d/airanks.net/phrases',
    );
    await expect(popup.getByTestId('brands-link')).toHaveAttribute(
      'href',
      'https://airanks.net/d/airanks.net/brands',
    );

    // The lookup paints the browser-action badge for the content tab.
    await expect
      .poll(() => worker.evaluate((id: number) => chrome.action.getBadgeText({ tabId: id }), tabId))
      .toBe('9');

    expect(dataResponses).toBeGreaterThanOrEqual(1);
  });

  test('second popup open is served from the ETag cache, not a fresh fetch', async ({ context, worker, extensionId }) => {
    let dataResponses = 0;
    let cacheValidations = 0;
    const etag = 'W/"e2e-cache"';
    await context.route(API_PATTERN, async (route) => {
      const ifNoneMatch = route.request().headers()['if-none-match'];
      if (ifNoneMatch === etag) {
        cacheValidations += 1;
        await route.fulfill({ status: 304, headers: { ETag: etag }, body: '' });
        return;
      }
      dataResponses += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { ETag: etag },
        body: JSON.stringify(rankedFixture),
      });
    });
    await mockCurrentSitePage(context);
    await createTab(context, worker, PAGE_URL, true);

    const first = await createTab(context, worker, `chrome-extension://${extensionId}/popup.html`, false);
    await expect(first.page.getByRole('meter')).toHaveAttribute('aria-valuenow', '9');
    await expect.poll(() => dataResponses).toBe(1);
    await first.page.close();

    const second = await createTab(context, worker, `chrome-extension://${extensionId}/popup.html`, false);
    // Renders instantly from the session cache, then revalidates via If-None-Match.
    await expect(second.page.getByRole('meter')).toHaveAttribute('aria-valuenow', '9');
    await expect.poll(() => cacheValidations).toBeGreaterThanOrEqual(1);

    // The full payload body was only ever sent once — the second popup's data came from
    // the ETag cache, not a fresh network fetch.
    expect(dataResponses).toBe(1);
  });

  test('403 blacklist envelope shows the blocked tile, not the offline tile', async ({ context, worker, extensionId }) => {
    await context.route(API_PATTERN, (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'domain_blacklisted', message: 'This domain is blacklisted. If you believe this is in error, please contact us: https://airanks.net/contact' } }),
      }),
    );
    await mockCurrentSitePage(context);
    await createTab(context, worker, PAGE_URL, true);

    const { page: popup } = await createTab(context, worker, `chrome-extension://${extensionId}/popup.html`, false);
    const blockedTile = popup.getByTestId('blocked-tile');
    await expect(blockedTile).toBeVisible();
    await expect(blockedTile).toContainText('blacklisted');
  });

  test('429 response shows the cooling-down UI', async ({ context, worker, extensionId }) => {
    await context.route(API_PATTERN, (route) =>
      route.fulfill({ status: 429, headers: { 'Retry-After': '30' }, body: '' }),
    );
    await mockCurrentSitePage(context);
    await createTab(context, worker, PAGE_URL, true);

    const { page: popup } = await createTab(context, worker, `chrome-extension://${extensionId}/popup.html`, false);
    const coolingTile = popup.getByTestId('cooling-tile');
    await expect(coolingTile).toBeVisible();
    await expect(coolingTile).toContainText('cooling down');
  });
});
