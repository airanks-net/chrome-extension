import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from '@webext-core/fake-browser';

vi.stubGlobal('browser', fakeBrowser);

const { recordLookup, listHistory, clearHistory, HISTORY_MAX } = await import('../../utils/history');

describe('lookup history', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('records newest first and dedupes by hostname', async () => {
    await recordLookup({ hostname: 'a.com', score: 4, tracked: true, at: 1 });
    await recordLookup({ hostname: 'b.com', score: 8, tracked: true, at: 2 });
    await recordLookup({ hostname: 'a.com', score: 5, tracked: true, at: 3 });

    const list = await listHistory();
    expect(list.map((row) => row.hostname)).toEqual(['a.com', 'b.com']);
    expect(list[0]?.score).toBe(5);
  });

  it('caps at HISTORY_MAX', async () => {
    for (let i = 0; i < HISTORY_MAX + 5; i++) {
      await recordLookup({ hostname: `h${i}.com`, score: 1, tracked: true, at: i });
    }
    expect(await listHistory()).toHaveLength(HISTORY_MAX);
  });

  it('clearHistory empties the store', async () => {
    await recordLookup({ hostname: 'a.com', score: 1, tracked: false });
    await clearHistory();
    expect(await listHistory()).toEqual([]);
  });
});
