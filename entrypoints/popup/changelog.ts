// Single source of truth for the toolbar's release notes. Every release MUST add an entry here
// (newest first) — the "What's new" popup note reads the CURRENT version's entry after an update,
// and CHANGELOG.md is kept in sync. No remote code, no network: pure local data (MV3-safe).
export interface Release {
  version: string;
  date: string; // YYYY-MM-DD
  notes: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '1.1.2',
    date: '2026-08-15',
    notes: [
      "New: a quick “What’s new” note after each update — so you always know what changed.",
      'Polish across the rank popup and file report.',
    ],
  },
  {
    version: '1.1.1',
    date: '2026-08-14',
    notes: [
      'New: guided setup opens a short walkthrough the first time you install AIR.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-08-14',
    notes: [
      "Auto-badge: turn it on to see any site’s AI Rank right on the toolbar icon as you browse.",
    ],
  },
  {
    version: '1.0.0',
    date: '2026-08-14',
    notes: ['First release 🎉 — see any site’s AI Rank, its AI files, and who it’s cited alongside.'],
  },
];

export function releaseFor(version: string): Release | undefined {
  return CHANGELOG.find((r) => r.version === version);
}
