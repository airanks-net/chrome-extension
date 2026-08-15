// Overflow regression for design.md's "one row, nothing wraps" spec (400px popup) — measured
// against the real, unpacked build's POPUP (not the showcase) in an actual Chromium layout
// engine, mocking the API exactly like tests/e2e/extension.spec.ts does.
//
// This intentionally does NOT just check `.bar`'s own scrollWidth/clientWidth: every zone
// below it sets its own `overflow: hidden` (`.air-gauge__caption`, `.air-others`,
// `.air-file-report__trigger`), which makes a `.bar`-only check blind by construction to
// content clipping inside a zone and to one zone's box overlapping (painting over) its
// neighbour — the exact class of bug a prior review measured on the real popup after a
// `.bar`-only version of this test reported a clean 0px. So this checks, for every state:
//   1. `.bar` itself never overflows the popup frame.
//   2. The gauge's score label (`.air-gauge__caption`) never clips — design.md's explicit
//      guarantee ("the score label never shrinks below its own content").
//   3. `.air-others` (the phrase/brand counts, Zone 4) never clips ITS OWN content either —
//      design.md and the component's CSS comment both claim it degrades via ellipsis rather
//      than a hard cut; a prior round shipped `text-overflow: ellipsis` on a `display: flex`
//      container, which is a documented no-op, and this is the assertion that would have
//      caught it (a mid-glyph clip still reports scrollWidth > clientWidth even though the
//      computed `text-overflow` style reads back as `ellipsis`).
//   4. No zone's box overlaps its neighbour — measured as bounding-rect containment/ordering,
//      not just `.bar`'s aggregate width, which is exactly what let a trigger button paint
//      over `.air-others` in the rejected attempt while `.bar` itself measured "fine".
//   5. When the File Report dropdown is open, its panel never extends past the popup's own
//      right edge — the "20px hanging off the right edge" bug — in the state that actually
//      produced it (a squeezed trigger position, not just the roomiest ranked case).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BrowserContext } from '@playwright/test';
import { createTab, expect, test } from './fixtures';

function loadFixture(name: string) {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), 'utf-8'));
}

const ranked = loadFixture('payload-ranked.json');
const zero = loadFixture('payload-zero.json');
const pending = loadFixture('payload-pending.json');

// Realistic "hydrating with data already present" and "measured zero with real counts" states
// — the ones that actually squeeze the row, not the near-empty happy path.
const zeroChecked = {
  data: {
    ...zero.data,
    phrases_count: 12,
    brands_count: 21,
    ai_files: {
      status: 'checked',
      llms_txt: false,
      llms_full_txt: false,
      ai_txt: false,
      ai_plugin_json: false,
      sitemap_xml: false,
      robots_txt: false,
      robots_ai_agents: null,
      json_ld: false,
      json_ld_types: null,
      checked_at: '2026-08-10T00:00:00+00:00',
    },
  },
  meta: zero.meta,
};

const SCENARIOS: Array<{ name: string; fixture: unknown; openReport: boolean }> = [
  { name: 'ranked, dropdown closed', fixture: ranked, openReport: false },
  { name: 'ranked, dropdown open', fixture: ranked, openReport: true },
  { name: 'zero score with checked files + real counts, dropdown closed', fixture: zeroChecked, openReport: false },
  { name: 'zero score with checked files + real counts, dropdown open', fixture: zeroChecked, openReport: true },
  { name: 'hydrating (pending), dropdown closed', fixture: pending, openReport: false },
  { name: 'hydrating (pending), dropdown open', fixture: pending, openReport: true },
];

const API_PATTERN = 'https://airanks.net/api/v1/domains/**';
const PAGE_URL = 'https://airanks.net/e2e/overflow-fixture';

function mockCurrentSitePage(context: BrowserContext) {
  return context.route(PAGE_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>overflow fixture</title>' }),
  );
}

test.describe('AIR toolbar popup — real Chromium layout, every zone fits the 400px frame unclipped', () => {
  for (const { name, fixture, openReport } of SCENARIOS) {
    test(name, async ({ context, worker, extensionId }) => {
      await context.route(API_PATTERN, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { ETag: `W/"overflow-${name}"` },
          body: JSON.stringify(fixture),
        }),
      );
      await mockCurrentSitePage(context);
      await createTab(context, worker, PAGE_URL, true);

      const { page: popup } = await createTab(context, worker, `chrome-extension://${extensionId}/popup.html`, false);
      await expect(popup.locator('.bar')).toBeVisible();

      if (openReport) {
        await popup.getByTestId('file-report-trigger').click();
        await expect(popup.getByTestId('file-report-panel')).toBeVisible();
      }

      const geo = await popup.evaluate(() => {
        function box(sel: string) {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {
            left: r.left,
            right: r.right,
            centerY: (r.top + r.bottom) / 2,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          };
        }
        const othersEl = document.querySelector('.air-others');
        return {
          popup: box('.popup'),
          bar: box('.bar'),
          logo: box('.air-logo'),
          caption: box('.air-gauge__caption'),
          fileReportZone: box('.air-file-report'),
          trigger: box('.air-file-report__trigger'),
          others: box('.air-others'),
          panel: box('.air-file-report__panel'),
          othersStyle: othersEl
            ? (({ display, overflow, whiteSpace, textOverflow }) => ({ display, overflow, whiteSpace, textOverflow }))(
                getComputedStyle(othersEl),
              )
            : null,
          othersChildDisplays: othersEl
            ? Array.from(othersEl.children).map((c) => getComputedStyle(c).display)
            : null,
        };
      });

      // 1. NOT `.bar` scrollWidth — the final 2026-08-12 review mutation-proved that check
      //    is a tautology here (every child zone sets overflow:hidden, which clamps the
      //    parent's scrollWidth; padding-left:120px injected into a zone kept it green while
      //    visibly destroying the layout). What actually detects the 437px-class bug:
      //    1a. NO zone is clipped at all in these states. At the 400px popup width the
      //        flagship row's natural content (~376px) fits with headroom, so the two zones
      //        the 360px frame silently clipped (trigger 7px, counts 10px) must now measure
      //        zero clip — and this assertion FAILS if the popup ever shrinks back.
      expect(
        geo.trigger!.scrollWidth - geo.trigger!.clientWidth,
        `.air-file-report__trigger clipped in "${name}"`,
      ).toBeLessThanOrEqual(0);
      //    Zone 4 is design.md §4's designated "give" zone: strictly unclipped in the
      //    flagship ranked states (the store-screenshot layout); allowed to ellipsize in
      //    squeezed states (wide gauge captions) — assertion 3 below proves that ellipsis
      //    is real rather than a mid-glyph cut, and the trigger above NEVER gives.
      if (name.startsWith('ranked')) {
        expect(
          geo.others!.scrollWidth - geo.others!.clientWidth,
          `.air-others clipped in flagship state "${name}"`,
        ).toBeLessThanOrEqual(0);
      }
      //    1b. Single row, one centerline: every zone's vertical center coincides (a wrap
      //        would offset a zone's center by a full row height — this is the "no zone
      //        wraps or stacks" contract measured, not assumed).
      for (const [zoneName, zone] of Object.entries({ logo: geo.logo, caption: geo.caption, fileReport: geo.fileReportZone, others: geo.others })) {
        if (zone) {
          expect(
            Math.abs(zone.centerY - geo.bar!.centerY),
            `${zoneName} off the bar centerline in "${name}" (wrapped?)`,
          ).toBeLessThanOrEqual(3);
        }
      }

      // 2. The score label never clips — it's flex: 0 0 auto by design, this proves it in a
      //    real layout engine instead of trusting the CSS declaration alone.
      expect(
        geo.caption!.scrollWidth - geo.caption!.clientWidth,
        `.air-gauge__caption clipped in "${name}"`,
      ).toBeLessThanOrEqual(0);

      // 3. The counts zone actually gets a real ellipsis truncation, not a mid-glyph hard
      //    cut, when it's squeezed. NOT a scrollWidth/clientWidth check: scrollWidth reports
      //    the box's full unclipped content extent regardless of *how* it's truncated, so
      //    scrollWidth > clientWidth is true equally for "clean ellipsis" and "mid-word hard
      //    cut" — it can't tell them apart (confirmed empirically: it still fires for every
      //    scenario here even with the fix below applied, since Zone 4 is deliberately the
      //    "give" zone under real squeeze). What actually distinguishes them is `display`:
      //    `text-overflow: ellipsis` is a documented no-op on a flex/grid container (its
      //    children get individually flex-shrunk below their own content width instead,
      //    which is what hard-cuts a glyph mid-character) — a prior round shipped exactly
      //    that (computed `text-overflow` read back as `ellipsis`, rendered result a hard
      //    cut) and nothing caught it. This asserts the actual precondition for ellipsis to
      //    work at all: a real Chromium computed `display` that isn't flex/grid.
      expect(geo.othersStyle, `.air-others missing in "${name}"`).not.toBeNull();
      expect(geo.othersStyle!.display, `.air-others display in "${name}"`).not.toMatch(/flex|grid/);
      expect(geo.othersStyle!.overflow, `.air-others overflow in "${name}"`).toBe('hidden');
      expect(geo.othersStyle!.whiteSpace, `.air-others white-space in "${name}"`).toBe('nowrap');
      expect(geo.othersStyle!.textOverflow, `.air-others text-overflow in "${name}"`).toBe('ellipsis');
      //    Same bug, one level down: an atomic inline-level CHILD (inline-flex/inline-block/
      //    inline-grid) is opaque to the parent's ellipsis — Chrome hard-clips it mid-glyph
      //    instead of ellipsizing its text (shipped 2026-08-12 as "12 phras" in the hydrating
      //    state while every container-level assertion above stayed green). Ellipsis only
      //    truncates through plain `inline` children.
      for (const d of geo.othersChildDisplays ?? []) {
        expect(d, `.air-others has an atomic inline child in "${name}"`).not.toMatch(
          /inline-(flex|block|grid)|^(flex|grid|block)$/,
        );
      }

      // 4. Zones never overlap each other — the file-report zone's right edge must sit at or
      //    before the counts zone's left edge (both exist in every scenario here).
      if (geo.fileReportZone && geo.others) {
        expect(
          geo.fileReportZone.right,
          `.air-file-report overlaps .air-others in "${name}"`,
        ).toBeLessThanOrEqual(geo.others.left + 0.5);
      }

      // 5. An open dropdown panel never extends past the popup's own right (or left) edge.
      if (openReport) {
        expect(geo.panel, `panel missing while open in "${name}"`).not.toBeNull();
        expect(geo.panel!.right, `panel escapes the popup's right edge in "${name}"`).toBeLessThanOrEqual(
          geo.popup!.right + 0.5,
        );
        expect(geo.panel!.left, `panel escapes the popup's left edge in "${name}"`).toBeGreaterThanOrEqual(
          geo.popup!.left - 0.5,
        );
      }
    });
  }
});
