import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import ShowcaseApp from '../../entrypoints/showcase/App.vue';
// Raw source of assets/tokens.css — the single source of truth the theme toggle depends on
// (see assets/tokens.css's `:root[data-theme]` blocks). Reading the real file, rather than
// only checking that a `data-theme` attribute flips, is what actually fails if someone deletes
// the light palette block (or re-forks a hardcoded copy into a component).
const tokensCss = readFileSync(resolve(process.cwd(), 'assets/tokens.css'), 'utf8');

const STATE_TILE_IDS = [
  'loading',
  'ranked-9',
  'ranked-4',
  'zero',
  'pending',
  'offline',
  'offline-cached',
  'rate-limited',
  'file-report-open',
];

describe('Showcase page', () => {
  it('mounts every design.md §🎭 state as its own labeled tile', () => {
    const wrapper = mount(ShowcaseApp);
    for (const id of STATE_TILE_IDS) {
      const tile = wrapper.get(`[data-testid="tile-${id}"]`);
      expect(tile.find('.showcase__tile-label').text().length).toBeGreaterThan(0);
    }
  });

  it('renders the ranked-9 tile with a filled meter and the zero tile with no-data text', () => {
    const wrapper = mount(ShowcaseApp);
    const ranked = wrapper.get('[data-testid="tile-ranked-9"]');
    expect(ranked.get('[role="meter"]').attributes('aria-valuenow')).toBe('9');
    const zero = wrapper.get('[data-testid="tile-zero"]');
    expect(zero.text()).toContain('not ranked yet');
  });

  it('renders the ranked-4 tile with its own distinct meter value, not a copy of ranked-9', () => {
    const wrapper = mount(ShowcaseApp);
    const rankedFour = wrapper.get('[data-testid="tile-ranked-4"]');
    expect(rankedFour.get('[role="meter"]').attributes('aria-valuenow')).toBe('4');
  });

  it('renders the zero tile as distinct from the pending tile — files checked, not hydrating', () => {
    const wrapper = mount(ShowcaseApp);
    const zero = wrapper.get('[data-testid="tile-zero"]');
    expect(zero.text()).not.toContain('measuring…');
    expect(zero.text()).not.toContain('checking files…');
    const pending = wrapper.get('[data-testid="tile-pending"]');
    expect(pending.text()).toContain('measuring…');
    expect(pending.text()).toContain('checking…');
  });

  it('renders the offline tile as a quiet error tile with no zones 2-4', () => {
    const wrapper = mount(ShowcaseApp);
    const offline = wrapper.get('[data-testid="tile-offline"]');
    expect(offline.text()).toContain("can't reach airanks.net");
    expect(offline.find('[role="meter"]').exists()).toBe(false);
  });

  it('renders the offline-cached tile with cached zones and no stale chrome', () => {
    const wrapper = mount(ShowcaseApp);
    const offlineCached = wrapper.get('[data-testid="tile-offline-cached"]');
    expect(offlineCached.find('[role="meter"]').exists()).toBe(true);
    expect(offlineCached.find('[data-testid="stale-dot"]').exists()).toBe(false);
  });

  it('renders the rate-limited tile with cached zones and no banner rows', () => {
    const wrapper = mount(ShowcaseApp);
    const rateLimited = wrapper.get('[data-testid="tile-rate-limited"]');
    expect(rateLimited.find('[role="meter"]').exists()).toBe(true);
    expect(rateLimited.text()).not.toContain('cooling down');
  });

  it('renders the loading tile as a skeleton', () => {
    const wrapper = mount(ShowcaseApp);
    const loading = wrapper.get('[data-testid="tile-loading"]');
    expect(loading.find('[data-testid="loading-skeleton"]').exists()).toBe(true);
    expect(loading.find('[role="meter"]').exists()).toBe(false);
  });

  it('renders no popup chrome below the bar (no footer, settings, or status rows) on any tile', () => {
    const wrapper = mount(ShowcaseApp);
    for (const id of STATE_TILE_IDS) {
      const tile = wrapper.get(`[data-testid="tile-${id}"]`);
      expect(tile.find('[data-testid="footer"]').exists()).toBe(false);
      expect(tile.find('[data-testid="settings"]').exists()).toBe(false);
    }
  });

  it('auto-opens the file-report-open tile so the jury sees the expanded dropdown, including the AI-summary disclosure', async () => {
    const wrapper = mount(ShowcaseApp);
    await flushPromises();
    const tile = wrapper.get('[data-testid="tile-file-report-open"]');
    expect(tile.get('[data-testid="file-report-trigger"]').attributes('aria-expanded')).toBe('true');
    const panel = tile.get('[data-testid="file-report-panel"]');
    expect(panel.findAll('[data-testid="file-row"]').length).toBeGreaterThan(0);
    expect(panel.find('[data-testid^="robots-verdict-"]').exists()).toBe(true);
    const summary = tile.get('[data-testid="ai-summary"]');
    expect((summary.element as HTMLDetailsElement).open).toBe(true);
  });

  it('keeps the file-report-open tile expanded after a theme toggle', async () => {
    const wrapper = mount(ShowcaseApp);
    await flushPromises();
    await wrapper.get('[data-testid="theme-toggle"]').trigger('click');
    await flushPromises();
    const tile = wrapper.get('[data-testid="tile-file-report-open"]');
    expect(tile.get('[data-testid="file-report-trigger"]').attributes('aria-expanded')).toBe('true');
    expect(tile.find('[data-testid="file-report-panel"]').exists()).toBe(true);
  });

  it('toggles a dark/light theme applied via data-theme on both the showcase root and the document root', async () => {
    const wrapper = mount(ShowcaseApp);
    const root = wrapper.get('.showcase');
    expect(root.attributes('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    await wrapper.get('[data-testid="theme-toggle"]').trigger('click');
    expect(root.attributes('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('sources both theme palettes from the single tokens.css file, not a hardcoded per-component copy', () => {
    // Fails loudly if someone re-forks the hexes into App.vue, or deletes the light block —
    // exactly the regression this whole fix exists to prevent.
    const rootBlock = tokensCss.match(/(?:^|\n):root\s*{([^}]*)}/);
    const lightMediaBlock = tokensCss.match(
      /@media \(prefers-color-scheme: light\)[^]*?:root:not\(\[data-theme='dark'\]\)\s*{([^}]*)}/,
    );
    const forcedLightBlock = tokensCss.match(/:root\[data-theme=['"]light['"]\]\s*{([^}]*)}/);
    expect(rootBlock).not.toBeNull();
    expect(lightMediaBlock).not.toBeNull();
    expect(forcedLightBlock).not.toBeNull();

    const darkGreen = rootBlock![1]!.match(/--air-green:\s*(#[0-9a-fA-F]+)/)?.[1];
    const lightGreenCanonical = rootBlock![1]!.match(/--air-light-green:\s*(#[0-9a-fA-F]+)/)?.[1];
    expect(darkGreen).toBeTruthy();
    expect(lightGreenCanonical).toBeTruthy();
    expect(darkGreen).not.toBe(lightGreenCanonical);

    // Both the "shipped popup reaches this via OS preference" block and the "showcase forces
    // this via data-theme" block must reference the SAME canonical var, not their own hex — the
    // exact thing that lets popup and showcase diverge while `darkGreen !== lightGreen` still
    // holds (the old guard's blind spot).
    expect(lightMediaBlock![1]).toContain('--air-green: var(--air-light-green)');
    expect(forcedLightBlock![1]).toContain('--air-green: var(--air-light-green)');

    // And the raw hexes themselves must each appear exactly once in the whole file — proving a
    // color swap really is a single edit, not two that can fall out of sync.
    const countOf = (hex: string) => (tokensCss.match(new RegExp(hex, 'g')) ?? []).length;
    expect(countOf(darkGreen!)).toBe(1);
    expect(countOf(lightGreenCanonical!)).toBe(1);
  });
});
