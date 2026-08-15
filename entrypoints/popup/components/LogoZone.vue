<template>
  <a
    class="air-logo"
    href="https://airanks.net"
    target="_blank"
    rel="noopener"
    aria-label="AIR — open airanks.net"
  >
    <span class="halftone-air" data-text="AIR">AIR</span>
  </a>
</template>

<script setup lang="ts"></script>

<style scoped>
.air-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  flex: 0 0 auto;
  padding: 0 8px;
  border: 1px solid var(--air-border-hairline);
  border-radius: 6px;
  text-decoration: none;
}

.air-logo:focus-visible {
  outline: 2px solid var(--air-green);
}

/* Ported from resources/css/app.css .halftone-air (lines 971-1010): background-clip:text
 * dot pattern (1.45px dots on a 5px grid, contrast(1.45) to keep the dots crisp) plus
 * ::before/::after offset copies of the same glyph via content:attr(data-text), which
 * fake a print-halftone double-strike. Dot color swapped from the site's ink token to
 * --air-halftone-dot (green family — see tokens.css) since this mark sits on the popup's
 * own dark surface, not the site's paper background.
 */
/* The site's own values (1.45px dot / 5px grid) are tuned for its 56-68px hero wordmark
 * (Header.vue) — at that size the dots read as texture inside thick letter strokes. This
 * chip is much smaller, so the grid is scaled down — but not all the way down proportionally:
 * a sub-1px dot radius rounds to nothing on a standard (non-retina, devicePixelRatio:1)
 * display — the radial-gradient just anti-aliases to a flat wash and the wordmark goes
 * invisible (verified: renders fine at 6x scale, blank at 1x). Dot radius is floored at 1px
 * so it survives a real 1x display; grid sized to still read as a halftone texture rather
 * than solid fill at this glyph size. Same technique as the source (background-clip:text dot
 * pattern, contrast boost, offset ::before/::after double-strike), tuned for both this size
 * and real (non-retina) pixel density. */
.halftone-air {
  position: relative;
  display: inline-block;
  font-family: var(--air-font-display);
  font-weight: 900;
  font-size: 23px;
  letter-spacing: -0.02em;
  background-image: radial-gradient(var(--air-halftone-dot) 1px, transparent 1.15px);
  background-size: 3px 3px;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: contrast(1.45);
}

.halftone-air::before,
.halftone-air::after {
  content: attr(data-text);
  position: absolute;
  background-image: radial-gradient(var(--air-halftone-dot) 1px, transparent 1.15px);
  background-size: 3px 3px;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  pointer-events: none;
}

.halftone-air::before {
  left: 1.6px;
  top: 1.1px;
  opacity: 0.92;
  z-index: -1;
}

.halftone-air::after {
  left: -1px;
  top: 1.5px;
  opacity: 0.78;
  z-index: -2;
}
</style>
