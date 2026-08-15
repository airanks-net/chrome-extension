import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { fakeBrowser } from '@webext-core/fake-browser';
import type { AirDomainPayload } from '../../utils/types';
import ranked from '../fixtures/payload-ranked.json';

vi.stubGlobal('browser', fakeBrowser);

const { default: MoreTools } = await import('../../entrypoints/popup/components/MoreTools.vue');
const { recordLookup } = await import('../../utils/history');

const data = ranked.data as AirDomainPayload;

describe('MoreTools', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.stubGlobal('URL', {
      createObjectURL: () => 'blob:fake',
      revokeObjectURL: () => {},
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('emits refresh when the refresh button is clicked', async () => {
    const wrapper = mount(MoreTools, {
      props: { hostname: 'wirecutter.com', data, datasetVersion: 'v-cobalt' },
    });
    await wrapper.get('[data-testid="refresh-now"]').trigger('click');
    expect(wrapper.emitted('refresh')).toHaveLength(1);
  });

  it('lists recorded history after toggle', async () => {
    await recordLookup({ hostname: 'wirecutter.com', score: 9, tracked: true, at: 1 });
    const wrapper = mount(MoreTools, {
      props: { hostname: 'example.com', data, datasetVersion: null },
    });
    await flushPromises();
    await wrapper.get('[data-testid="history-toggle"]').trigger('click');
    expect(wrapper.get('[data-testid="history-list"]').text()).toContain('wirecutter.com');
  });
});
