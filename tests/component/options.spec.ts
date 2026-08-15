import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { fakeBrowser } from '@webext-core/fake-browser';

// `wxt/browser`'s `browser` binding is computed once, at module-evaluation time, from
// `globalThis.browser` (see tests/component/app.spec.ts for the same pattern). It must be
// installed before `App.vue` (which imports `wxt/browser`) is first imported.
vi.stubGlobal('browser', fakeBrowser);

const { default: App } = await import('../../entrypoints/options/App.vue');

// Same overload-inference issue as tests/component/app.spec.ts's asAsyncMock: permissions.*'s
// legacy callback overload wins TS's generic inference over the promise-returning one.
type AsyncMock<T> = { mockResolvedValue: (v: T) => void };
function asAsyncMock<T>(spy: ReturnType<typeof vi.spyOn>): AsyncMock<T> {
  return spy as unknown as AsyncMock<T>;
}

// `wrapper.find(...)`'s DOMWrapper types as the generic `Element`, not `HTMLInputElement` —
// `.find` can't narrow a string-with-attribute-selector to a tag's real element type.
function checkboxEl(wrapper: VueWrapper): HTMLInputElement {
  return wrapper.find('input[type="checkbox"]').element as HTMLInputElement;
}

beforeEach(() => {
  fakeBrowser.reset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('options page: auto-badge toggle', () => {
  it('mirrors an already-granted `tabs` permission on load', async () => {
    asAsyncMock<boolean>(vi.spyOn(fakeBrowser.permissions, 'contains')).mockResolvedValue(true);

    const wrapper = mount(App);
    await flushMicrotasks();

    expect(checkboxEl(wrapper).checked).toBe(true);
  });

  it('starts unchecked when `tabs` was never granted', async () => {
    asAsyncMock<boolean>(vi.spyOn(fakeBrowser.permissions, 'contains')).mockResolvedValue(false);

    const wrapper = mount(App);
    await flushMicrotasks();

    expect(checkboxEl(wrapper).checked).toBe(false);
  });

  it('requests `tabs` when the checkbox is switched on, and reflects the grant', async () => {
    asAsyncMock<boolean>(vi.spyOn(fakeBrowser.permissions, 'contains')).mockResolvedValue(false);
    asAsyncMock<boolean>(vi.spyOn(fakeBrowser.permissions, 'request')).mockResolvedValue(true);

    const wrapper = mount(App);
    await flushMicrotasks();
    await wrapper.find('input[type="checkbox"]').setValue(true);
    await flushMicrotasks();

    expect(fakeBrowser.permissions.request).toHaveBeenCalledWith({ permissions: ['tabs'] });
    expect(checkboxEl(wrapper).checked).toBe(true);
  });

  it('reverts the checkbox to unchecked when the user denies the permission prompt', async () => {
    asAsyncMock<boolean>(vi.spyOn(fakeBrowser.permissions, 'contains')).mockResolvedValue(false);
    asAsyncMock<boolean>(vi.spyOn(fakeBrowser.permissions, 'request')).mockResolvedValue(false);

    const wrapper = mount(App);
    await flushMicrotasks();
    await wrapper.find('input[type="checkbox"]').setValue(true);
    await flushMicrotasks();

    expect(checkboxEl(wrapper).checked).toBe(false);
  });

  it('removes `tabs` when the checkbox is switched off', async () => {
    asAsyncMock<boolean>(vi.spyOn(fakeBrowser.permissions, 'contains')).mockResolvedValue(true);
    asAsyncMock<boolean>(vi.spyOn(fakeBrowser.permissions, 'remove')).mockResolvedValue(true);

    const wrapper = mount(App);
    await flushMicrotasks();
    await wrapper.find('input[type="checkbox"]').setValue(false);
    await flushMicrotasks();

    expect(fakeBrowser.permissions.remove).toHaveBeenCalledWith({ permissions: ['tabs'] });
    expect(checkboxEl(wrapper).checked).toBe(false);
  });
});
