// Bounded local lookup history. chrome.storage.local so it survives the session.
// Hostname + last observed score only — nothing the API did not already see.

import { browser } from 'wxt/browser';

export const HISTORY_KEY = 'air:history';
export const HISTORY_MAX = 20;

export interface HistoryEntry {
  hostname: string;
  score: number;
  tracked: boolean;
  at: number;
}

export async function listHistory(): Promise<HistoryEntry[]> {
  const stored = await browser.storage.local.get(HISTORY_KEY);
  const raw = stored[HISTORY_KEY];
  return Array.isArray(raw) ? (raw as HistoryEntry[]) : [];
}

export async function recordLookup(entry: Omit<HistoryEntry, 'at'> & { at?: number }): Promise<HistoryEntry[]> {
  const next: HistoryEntry = {
    hostname: entry.hostname,
    score: entry.score,
    tracked: entry.tracked,
    at: entry.at ?? Date.now(),
  };
  const current = await listHistory();
  const deduped = current.filter((row) => row.hostname !== next.hostname);
  const list = [next, ...deduped].slice(0, HISTORY_MAX);
  await browser.storage.local.set({ [HISTORY_KEY]: list });
  return list;
}

export async function clearHistory(): Promise<void> {
  await browser.storage.local.remove(HISTORY_KEY);
}
