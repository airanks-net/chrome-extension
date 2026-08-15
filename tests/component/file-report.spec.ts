import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import FileReport from '../../entrypoints/popup/components/FileReport.vue';
import type { AirAiFiles } from '../../utils/types';
import ranked from '../fixtures/payload-ranked.json';
import blockedBots from '../fixtures/payload-blocked-bots.json';
import pending from '../fixtures/payload-pending.json';

const rankedAiFiles = ranked.data.ai_files as AirAiFiles;
const blockedAiFiles = blockedBots.data.ai_files as AirAiFiles;

const EXPECTED_ROW_ORDER = [
  'llms.txt',
  'llms-full.txt',
  'ai.txt',
  'ai-plugin.json',
  'sitemap.xml',
  'robots.txt',
  'JSON-LD (site)',
  'JSON-LD (this page)',
];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-08-12T16:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

function mountReport(overrides: Partial<InstanceType<typeof FileReport>['$props']> = {}) {
  return mount(FileReport, {
    props: {
      aiFiles: rankedAiFiles,
      hostname: 'wirecutter.com',
      pageJsonLdTypes: ['Review', 'FAQPage'],
      summary: ranked.data.summary,
      summaryGeneratedAt: ranked.data.summary_generated_at,
      ...overrides,
    },
  });
}

describe('FileReport', () => {
  it('closed trigger shows the headline file status plus a count of other present files', () => {
    const wrapper = mountReport();
    const trigger = wrapper.get('[data-testid="file-report-trigger"]');
    expect(trigger.text()).toContain('llms.txt');
    expect(trigger.text()).toContain('✅');
    // other present flags besides llms_txt: sitemap_xml, robots_txt, json_ld = 3
    expect(trigger.text()).toContain('+3');
    expect(wrapper.get('[data-testid="file-report-trigger"]').attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[data-testid="file-report-panel"]').exists()).toBe(false);
    // design-jury round 1: the "llms.txt ✅ +3" glyph label stays visually as-is, but needs a
    // real sentence for assistive tech (and a hover tooltip for sighted users).
    expect(trigger.attributes('aria-label')).toBe(
      'File report: llms.txt present, 3 more AI files detected — open details',
    );
    expect(trigger.attributes('title')).toBe(trigger.attributes('aria-label'));
  });

  it('open state lists all rows in design.md order with present rows as links and absent rows inert', async () => {
    const wrapper = mountReport();
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    expect(wrapper.get('[data-testid="file-report-trigger"]').attributes('aria-expanded')).toBe('true');

    const rows = wrapper.findAll('[data-testid="file-row"]');
    expect(rows.map((r) => r.attributes('data-file-label'))).toEqual(EXPECTED_ROW_ORDER);

    const llms = rows[0]!;
    expect(llms.element.tagName).toBe('A');
    expect(llms.attributes('href')).toBe('https://wirecutter.com/llms.txt');
    expect(llms.attributes('target')).toBe('_blank');

    const llmsFull = rows[1]!;
    expect(llmsFull.element.tagName).not.toBe('A');
    expect(llmsFull.attributes('href')).toBeUndefined();

    const aiPlugin = rows.find((r) => r.attributes('data-file-label') === 'ai-plugin.json')!;
    // ranked fixture: ai_plugin_json is false -> inert
    expect(aiPlugin.element.tagName).not.toBe('A');

    const sitemap = rows.find((r) => r.attributes('data-file-label') === 'sitemap.xml')!;
    expect(sitemap.attributes('href')).toBe('https://wirecutter.com/sitemap.xml');

    const robots = rows.find((r) => r.attributes('data-file-label') === 'robots.txt')!;
    expect(robots.attributes('href')).toBe('https://wirecutter.com/robots.txt');
  });

  it('robots row expands a per-bot grid with symbol + label, never color alone', async () => {
    const wrapper = mount(FileReport, {
      props: {
        aiFiles: blockedAiFiles,
        hostname: 'gatekept.example',
        pageJsonLdTypes: [],
        summary: null,
        summaryGeneratedAt: null,
      },
    });
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    const gptbot = wrapper.get('[data-testid="robots-verdict-GPTBot"]');
    expect(gptbot.attributes('aria-label')).toBe('GPTBot: blocked');
    expect(gptbot.text()).toContain('GPTBot');
    expect(gptbot.text()).toContain('blocked');
  });

  it('labels the two JSON-LD rows distinctly as site vs this page', async () => {
    const wrapper = mountReport();
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    const site = wrapper.get('[data-file-label="JSON-LD (site)"]');
    expect(site.text()).toContain('Organization');
    const page = wrapper.get('[data-file-label="JSON-LD (this page)"]');
    expect(page.text()).toContain('Review');
    expect(page.text()).toContain('FAQPage');
  });

  it('renders the AI-summary disclosure verbatim with a relative generated date when present', async () => {
    const wrapper = mountReport();
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    const summary = wrapper.get('[data-testid="ai-summary"]');
    expect(summary.text()).toContain(ranked.data.summary);
    expect(summary.text()).toMatch(/generated/i);
  });

  it('hides the AI-summary row entirely when summary is null', async () => {
    const wrapper = mount(FileReport, {
      props: {
        aiFiles: blockedAiFiles,
        hostname: 'gatekept.example',
        pageJsonLdTypes: [],
        summary: null,
        summaryGeneratedAt: null,
      },
    });
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    expect(wrapper.find('[data-testid="ai-summary"]').exists()).toBe(false);
  });

  it('shows the docs link in the footer, with no duplicate "checked ago" freshness stamp', async () => {
    const wrapper = mountReport();
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    // design-jury round 1: the popup footer (App.vue) is the ONE canonical "checked Xh ago"
    // stamp now — this dropdown footer used to carry a second, independently-computed one
    // that could disagree with it. Only dataset + docs identity live here.
    expect(wrapper.get('[data-testid="file-report-footer"]').text()).not.toMatch(/ago/);
    const docsLink = wrapper.get('[data-testid="file-report-docs-link"]');
    expect(docsLink.element.tagName).toBe('A');
    expect(docsLink.attributes('href')).toBe('https://airanks.net/docs');
    expect(docsLink.attributes('target')).toBe('_blank');
  });

  // design.md feedback: the dataset version tag was deleted from the bar (TheOthers.vue) —
  // it now lives only in this footer.
  it('leads the open panel with the Get Full Observation CTA linking to the domain report', async () => {
    const wrapper = mountReport();
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    const cta = wrapper.get('[data-testid="full-observation-cta"]');
    expect(cta.text()).toContain('Get Full Observation');
    expect(cta.attributes('href')).toBe('https://airanks.net/d/wirecutter.com');
    // The CTA must be the panel's FIRST interactive element — it is the point of the panel.
    const panel = wrapper.get('[data-testid="file-report-panel"]');
    expect(panel.element.querySelector('a, button')?.getAttribute('data-testid')).toBe('full-observation-cta');
  });

  it('shows the dataset version tag in the footer when provided, linking to the domain report', async () => {
    const wrapper = mountReport({ datasetVersion: 'v-cobalt' });
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    const tag = wrapper.get('[data-testid="file-report-dataset"]');
    expect(tag.text()).toBe('v-cobalt');
    expect(tag.attributes('href')).toBe('https://airanks.net/d/wirecutter.com');
    expect(tag.attributes('target')).toBe('_blank');
  });

  it('omits the dataset tag entirely when no dataset version is known yet', async () => {
    const wrapper = mountReport({ datasetVersion: null });
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    expect(wrapper.find('[data-testid="file-report-dataset"]').exists()).toBe(false);
  });

  it('closes on Escape', async () => {
    const wrapper = mountReport();
    const trigger = wrapper.get('[data-testid="file-report-trigger"]');
    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    await trigger.trigger('keydown', { key: 'Escape' });
    expect(trigger.attributes('aria-expanded')).toBe('false');
  });

  it('closes on Escape even when focus is inside the panel, not the trigger', async () => {
    const wrapper = mountReport();
    const trigger = wrapper.get('[data-testid="file-report-trigger"]');
    await trigger.trigger('click');
    // Escape fired from a row deep inside the panel, never touching the trigger.
    await wrapper.get('[data-file-label="llms.txt"]').trigger('keydown', { key: 'Escape' });
    expect(trigger.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[data-testid="file-report-panel"]').exists()).toBe(false);
  });

  it('moves focus into the panel on open and supports arrow-key row navigation', async () => {
    const wrapper = mount(FileReport, {
      attachTo: document.body,
      props: {
        aiFiles: rankedAiFiles,
        hostname: 'wirecutter.com',
        pageJsonLdTypes: ['Review', 'FAQPage'],
        summary: ranked.data.summary,
        summaryGeneratedAt: ranked.data.summary_generated_at,
      },
    });
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    await nextTick();
    // The CTA is deliberately the panel's first focusable — initial focus lands there, and
    // arrow keys walk from it into the file rows.
    expect(document.activeElement).toBe(wrapper.get('[data-testid="full-observation-cta"]').element);

    const rows = wrapper.findAll('[data-testid="file-row"]').filter((r) => r.element.tagName === 'A');
    await wrapper.get('[data-testid="file-report-panel"]').trigger('keydown', { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[0]!.element);

    await wrapper.get('[data-testid="file-report-panel"]').trigger('keydown', { key: 'ArrowUp' });
    expect(document.activeElement).toBe(wrapper.get('[data-testid="full-observation-cta"]').element);
    wrapper.unmount();
  });

  it('closes when a click lands outside the component', async () => {
    const wrapper = mount(FileReport, {
      attachTo: document.body,
      props: {
        aiFiles: rankedAiFiles,
        hostname: 'wirecutter.com',
        pageJsonLdTypes: ['Review', 'FAQPage'],
        summary: ranked.data.summary,
        summaryGeneratedAt: ranked.data.summary_generated_at,
      },
    });
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    expect(wrapper.get('[data-testid="file-report-trigger"]').attributes('aria-expanded')).toBe('true');

    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await nextTick();
    expect(wrapper.find('[data-testid="file-report-panel"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('exposes aria-controls on the trigger once open, never a dangling IDREF while collapsed', async () => {
    const wrapper = mountReport();
    const trigger = wrapper.get('[data-testid="file-report-trigger"]');
    // the panel doesn't exist in the DOM until opened (v-if) — aria-controls must not
    // reference an id that isn't there.
    expect(trigger.attributes('aria-controls')).toBeUndefined();
    expect(trigger.attributes('aria-haspopup')).toBeUndefined();
    await trigger.trigger('click');
    expect(trigger.attributes('aria-controls')).toBe('air-file-report-panel');
  });

  it('renders the AI-summary row as a collapsed disclosure by default', async () => {
    const wrapper = mountReport();
    await wrapper.get('[data-testid="file-report-trigger"]').trigger('click');
    const details = wrapper.get('[data-testid="ai-summary"]');
    expect((details.element as HTMLDetailsElement).open).toBe(false);
  });

  it('shows a checking-files spinner while ai_files is pending', () => {
    const wrapper = mount(FileReport, {
      props: {
        aiFiles: pending.data.ai_files as { status: 'pending' },
        hostname: pending.data.hostname,
        pageJsonLdTypes: [],
        summary: pending.data.summary,
        summaryGeneratedAt: pending.data.summary_generated_at,
      },
    });
    const trigger = wrapper.get('[data-testid="file-report-trigger"]');
    expect(trigger.text()).toContain('checking…');
    expect(wrapper.find('.air-file-report__spinner').exists()).toBe(true);
  });
});
