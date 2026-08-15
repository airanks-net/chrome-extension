import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import TheOthers from '../../entrypoints/popup/components/TheOthers.vue';
import ranked from '../fixtures/payload-ranked.json';

function mountOthers(overrides: Record<string, unknown> = {}) {
  return mount(TheOthers, {
    props: {
      phrasesCount: ranked.data.phrases_count,
      brandsCount: ranked.data.brands_count,
      hostname: ranked.data.hostname,
      ...overrides,
    },
  });
}

describe('TheOthers', () => {
  it('links the phrase count to the domain phrases page', () => {
    const wrapper = mountOthers();
    const link = wrapper.get('[data-testid="phrases-link"]');
    expect(link.text()).toContain('87 phrases');
    expect(link.attributes('href')).toBe('https://airanks.net/d/wirecutter.com/phrases');
  });

  it('links the brand count to the domain brands page', () => {
    const wrapper = mountOthers();
    const link = wrapper.get('[data-testid="brands-link"]');
    expect(link.text()).toContain('143 brands');
    expect(link.attributes('href')).toBe('https://airanks.net/d/wirecutter.com/brands');
  });

  it('hides count links when a count is 0', () => {
    const wrapper = mountOthers({ phrasesCount: 0, brandsCount: 0 });
    expect(wrapper.find('[data-testid="phrases-link"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="brands-link"]').exists()).toBe(false);
  });

  // design.md feedback: the AI-access dot row and the dataset version tag were deleted
  // from the bar entirely — per-bot verdicts and the dataset tag now live only inside the
  // File Report dropdown (see file-report.spec.ts). Nothing to assert here but their absence.
  it('renders no AI-access dots and no dataset tag — those moved into the File Report dropdown', () => {
    const wrapper = mountOthers();
    expect(wrapper.find('[data-testid^="bot-dot-"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="dataset-tag"]').exists()).toBe(false);
  });
});
