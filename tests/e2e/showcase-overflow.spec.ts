// Overflow regression for the showcase page itself — the artifact the design jury actually
// reviews (showcase.html ships in the built extension/zip; see entrypoints/showcase). Prior
// to this test, only tests/e2e/overflow.spec.ts existed, and it deliberately drives the real
// popup, never the showcase, while tests/component/showcase.spec.ts runs under happy-dom
// (no real layout at all). Neither could have caught a real Chromium clip: the showcase pins
// the 'file report — open' tile's dropdown via FileReport.vue's `staticPanel` prop
// (`position: static`, not the popup's floating overlay) so the tile card grows to contain
// it — and a prior round shipped a version where the panel's ancestor zone still clipped it,
// hard-cutting "OAI-SearchBot allowed" down to "OA Searcl allowe" with nothing red anywhere
// in the test suite.
import { createTab, expect, test } from './fixtures';

test.describe('AIR toolbar showcase — every tile stays inside its own 400px frame, single row', () => {
  test('no tile clips a zone or wraps to a second row, and the pinned-open File Report panel is never clipped', async ({
    context,
    worker,
    extensionId,
  }) => {
    const { page } = await createTab(context, worker, `chrome-extension://${extensionId}/showcase.html`, true);
    await expect(page.locator('[data-testid="tile-file-report-open"]')).toBeVisible();
    await expect(page.getByTestId('file-report-panel')).toBeVisible();

    // NOT a `.bar` scrollWidth check — the 2026-08-12 final review proved that unfailable
    // twice over (child zones' overflow:hidden clamps the parent; the old global flex-wrap
    // converted horizontal overflow into a second ROW, which scrollWidth can't see at all).
    // Instead, per tile: (a) the two "give" zones report zero clipped content; (b) every
    // zone's vertical center sits on the bar's centerline — a wrap offsets it by a full row.
    // tile-file-report-open is exempt from (b): its pinned-open panel wraps BY DESIGN
    // (`.bar--panel-open`, see showcase App.vue).
    const problems = await page.evaluate(() => {
      const bad: string[] = [];
      document.querySelectorAll('.showcase__tile').forEach((tile) => {
        const id = tile.getAttribute('data-testid') ?? '?';
        const bar = tile.querySelector('.bar');
        if (!bar) return;
        // Trigger never clips (interactive control, flex-shrink:0); .air-others is the
        // designated give zone and may ellipsize on squeezed tiles — its real-ellipsis
        // preconditions are asserted in overflow.spec.ts assertion 3.
        for (const sel of ['.air-file-report__trigger']) {
          const el = tile.querySelector(sel);
          if (el && el.scrollWidth - el.clientWidth > 0.5) {
            bad.push(`${id}: ${sel} clipped (${el.scrollWidth} > ${el.clientWidth})`);
          }
        }
        if (id !== 'tile-file-report-open') {
          const barRect = bar.getBoundingClientRect();
          const barCenter = (barRect.top + barRect.bottom) / 2;
          for (const sel of ['.air-logo', '.air-gauge__caption', '.air-file-report', '.air-others']) {
            const el = tile.querySelector(sel);
            if (!el) continue;
            const r = el.getBoundingClientRect();
            if (Math.abs((r.top + r.bottom) / 2 - barCenter) > 3) {
              bad.push(`${id}: ${sel} off the centerline (wrapped to a second row?)`);
            }
          }
        }
      });
      return bad;
    });
    expect(problems, JSON.stringify(problems)).toEqual([]);

    // The specific defect this test exists to catch: the pinned-open panel's own content
    // (not just its outer box) must not be clipped by an ancestor.
    const panelGeo = await page.evaluate(() => {
      const panel = document.querySelector(
        '[data-testid="tile-file-report-open"] [data-testid="file-report-panel"]',
      );
      if (!panel) return null;
      return { scrollWidth: panel.scrollWidth, clientWidth: panel.clientWidth };
    });
    expect(panelGeo, 'file-report-open panel missing').not.toBeNull();
    expect(
      panelGeo!.scrollWidth - panelGeo!.clientWidth,
      'file-report-open panel content clipped',
    ).toBeLessThanOrEqual(0.5);
  });
});
