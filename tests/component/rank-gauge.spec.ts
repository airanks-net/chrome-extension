import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import RankGauge from '../../entrypoints/popup/components/RankGauge.vue';

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RankGauge', () => {
  it('renders a filled meter for a ranked score', () => {
    stubMatchMedia(false);
    const wrapper = mount(RankGauge, {
      props: { score: 9, tracked: true, pending: false, percentile: 0.9231, occurrences: 412 },
    });
    const meter = wrapper.get('[role="meter"]');
    expect(meter.attributes('aria-valuenow')).toBe('9');
    expect(meter.attributes('aria-valuemin')).toBe('0');
    expect(meter.attributes('aria-valuemax')).toBe('10');
    const fill = wrapper.get('.air-gauge__fill');
    expect(fill.attributes('style')).toContain('width: 90%');
    expect(wrapper.text()).toContain('9 / 10');
    expect(wrapper.get('.air-gauge__value').classes()).toContain('tabular-nums');
  });

  it('renders the no-data state for score 0 with a coherent meter valuetext and no x/10', () => {
    stubMatchMedia(false);
    const wrapper = mount(RankGauge, {
      props: { score: 0, tracked: false, pending: false, percentile: null, occurrences: 0 },
    });
    expect(wrapper.get('.air-gauge__track').classes()).toContain('air-gauge__track--dashed');
    expect(wrapper.text()).toContain('not ranked yet');
    expect(wrapper.text()).not.toMatch(/\d+\s*\/\s*10/);
    // design-jury round 1: role=meter stays present (valid ARIA needs a valuenow, which 0
    // satisfies) but aria-valuetext overrides the announced value so a screen reader says
    // "not ranked yet" instead of a bare, misleadingly-real "0".
    const meter = wrapper.get('[role="meter"]');
    expect(meter.attributes('aria-valuenow')).toBe('0');
    expect(meter.attributes('aria-valuetext')).toBe('not ranked yet');
  });

  it('shows a measuring shimmer while ai_files is hydrating', () => {
    stubMatchMedia(false);
    const wrapper = mount(RankGauge, {
      props: { score: 6, tracked: true, pending: true, percentile: 0.612, occurrences: 38 },
    });
    expect(wrapper.text()).toContain('measuring…');
    expect(wrapper.find('.air-gauge--shimmer').exists()).toBe(true);
    // design-jury round 1: pending state exposes itself to assistive tech too, not just
    // sighted users watching the shimmer.
    const meter = wrapper.get('[role="meter"]');
    expect(meter.attributes('aria-busy')).toBe('true');
    expect(meter.attributes('aria-valuetext')).toBe('measuring');
  });

  it('disables the fill animation class under prefers-reduced-motion', () => {
    stubMatchMedia(true);
    const reduced = mount(RankGauge, {
      props: { score: 9, tracked: true, pending: false, percentile: 0.9, occurrences: 10 },
    });
    expect(reduced.get('.air-gauge__fill').classes()).not.toContain('air-gauge__fill--animate');

    stubMatchMedia(false);
    const normal = mount(RankGauge, {
      props: { score: 9, tracked: true, pending: false, percentile: 0.9, occurrences: 10 },
    });
    expect(normal.get('.air-gauge__fill').classes()).toContain('air-gauge__fill--animate');
  });

  it('also drops the shimmer class under prefers-reduced-motion while pending', () => {
    stubMatchMedia(true);
    const wrapper = mount(RankGauge, {
      props: { score: 6, tracked: true, pending: true, percentile: 0.612, occurrences: 38 },
    });
    expect(wrapper.text()).toContain('measuring…');
    expect(wrapper.find('.air-gauge--shimmer').exists()).toBe(false);
  });

  it('links the whole gauge to the domain page and exposes a percentile/occurrences tooltip', () => {
    stubMatchMedia(false);
    const wrapper = mount(RankGauge, {
      props: {
        score: 9,
        tracked: true,
        pending: false,
        percentile: 0.9231,
        occurrences: 412,
        hostname: 'wirecutter.com',
      },
    });
    const link = wrapper.get('a.air-gauge');
    expect(link.attributes('href')).toBe('https://airanks.net/d/wirecutter.com');
    expect(link.attributes('target')).toBe('_blank');
    expect(link.attributes('rel')).toBe('noopener');
    expect(link.attributes('title')).toContain('92');
    expect(link.attributes('title')).toContain('412');
  });

  it('uses correct ordinal suffixes in the percentile tooltip, including the 11-13 exception', () => {
    stubMatchMedia(false);
    const cases: Array<[number, string]> = [
      [0.92, '92nd'],
      [0.01, '1st'],
      [0.02, '2nd'],
      [0.03, '3rd'],
      [0.11, '11th'],
      [0.12, '12th'],
      [0.13, '13th'],
      [0.21, '21st'],
    ];
    for (const [percentile, expected] of cases) {
      const wrapper = mount(RankGauge, {
        props: { score: 9, tracked: true, pending: false, percentile, occurrences: 1, hostname: 'x.com' },
      });
      expect(wrapper.get('a.air-gauge').attributes('title')).toContain(`${expected} percentile`);
    }
  });

  it('treats an untracked domain as no-data even if a stale nonzero score slips through', () => {
    stubMatchMedia(false);
    const wrapper = mount(RankGauge, {
      props: { score: 7, tracked: false, pending: false, percentile: null, occurrences: 0 },
    });
    expect(wrapper.get('.air-gauge__track').classes()).toContain('air-gauge__track--dashed');
    expect(wrapper.text()).toContain('not ranked yet');
    expect(wrapper.get('[role="meter"]').attributes('aria-valuetext')).toBe('not ranked yet');
  });

  it('renders a plain non-link gauge with no tooltip when hostname/percentile are unavailable', () => {
    stubMatchMedia(false);
    const wrapper = mount(RankGauge, {
      props: { score: 0, tracked: false, pending: false, percentile: null, occurrences: 0 },
    });
    expect(wrapper.find('a.air-gauge').exists()).toBe(false);
    expect(wrapper.get('.air-gauge').attributes('title')).toBeUndefined();
  });
});
