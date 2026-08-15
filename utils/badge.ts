// Maps an AIR score to the browser-action badge text/color. Pure, no chrome.* calls.
// Design constraint (design.md §🎨): the gauge/badge stays in the green family — fill
// length/shade communicates the score, never a hue swap to amber/red (color-blind safe).
// Badge text has Chrome's ~4-char limit and must never render empty.

// Mirrors assets/tokens.css --air-green / --air-text-muted. Keep in sync manually —
// the browser action badge has no access to CSS custom properties.
const BADGE_GREEN = '#00c46a';
const BADGE_MUTED = '#8aa39a';
const NOT_RANKED_TEXT = '–'; // en dash — "no data" is a state, not a zero

export function scoreToBadge(score: number, tracked: boolean): { text: string; color: string } {
  if (!tracked || score <= 0) {
    return { text: NOT_RANKED_TEXT, color: BADGE_MUTED };
  }
  return { text: String(score), color: BADGE_GREEN };
}
