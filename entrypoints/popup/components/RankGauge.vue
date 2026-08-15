<template>
  <component
    :is="hostname ? 'a' : 'div'"
    class="air-gauge"
    v-bind="linkAttrs"
    :title="tooltipText"
  >
    <div
      role="meter"
      class="air-gauge__track"
      :class="{ 'air-gauge__track--dashed': isZero }"
      :aria-valuenow="isZero ? 0 : score"
      aria-valuemin="0"
      aria-valuemax="10"
      :aria-valuetext="meterValueText"
      :aria-busy="pending ? 'true' : undefined"
      :aria-label="isZero ? 'AIR rank not ranked yet' : `AIR rank ${score} of 10`"
    >
      <div
        v-if="!isZero"
        class="air-gauge__fill"
        :class="{ 'air-gauge__fill--animate': !reducedMotion }"
        :style="{ width: fillPercent + '%' }"
      />
    </div>
    <div class="air-gauge__caption" :class="{ 'air-gauge--shimmer': pending && !reducedMotion }">
      <span v-if="isZero" class="air-gauge__label">not ranked yet</span>
      <span v-else class="air-gauge__value tabular-nums">
        <strong>{{ score }}</strong> <span class="air-gauge__of-ten">/ 10</span>
      </span>
      <span v-if="pending" class="air-gauge__measuring">measuring…</span>
    </div>
  </component>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

const props = defineProps<{
  score: number;
  tracked: boolean;
  pending: boolean;
  percentile: number | null;
  occurrences: number;
  hostname?: string | null;
}>();

// score 0 is the documented no-data state; an untracked domain never has a real score
// either (mirrors utils/badge.ts's `!tracked || score <= 0` no-data rule).
const isZero = computed(() => !props.tracked || props.score === 0);
const fillPercent = computed(() => Math.max(0, Math.min(100, (props.score / 10) * 100)));

// design-jury round 1: pending always announces "measuring" (it overrides a stale/zero
// score reading as final); otherwise the zero state gets its own valuetext since
// aria-valuenow="0" alone would read as a real (if terrible) score rather than "no data".
// A ranked, non-pending meter needs no valuetext override — aria-valuenow already speaks it.
const meterValueText = computed(() => {
  if (props.pending) return 'measuring';
  if (isZero.value) return 'not ranked yet';
  return undefined;
});

const reducedMotion = ref(
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false,
);

// design.md Zone 2: click -> this domain's page on airanks.net.
const linkAttrs = computed(() =>
  props.hostname
    ? { href: `https://airanks.net/d/${props.hostname}`, target: '_blank', rel: 'noopener' }
    : {},
);

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

// design.md Zone 2: hover -> tooltip with percentile + occurrences.
const tooltipText = computed(() => {
  if (props.percentile == null) return undefined;
  const pct = Math.round(props.percentile * 100);
  return `${ordinal(pct)} percentile · ${props.occurrences} occurrences`;
});
</script>

<style scoped>
/* design.md feedback: the score sits INLINE to the right of the track now, not centered
   below it — one row, not two. The gauge flexes to fill whatever room the bar's other
   (shrinkable) zones leave, instead of reserving a fixed 120px, which is what let the bar
   overflow the 360px popup frame.
   min-width is deliberately left at its default (`auto`, not `0`) — for a flex item that's
   itself a flex container, `auto` resolves to the sum of ITS children's own minimum sizes,
   which is exactly the floor this needs: the track's 48px min plus the caption's full
   (non-shrinking, see .air-gauge__caption below) content width. `min-width: 0` here would
   let the outer bar squeeze this zone smaller than that floor, and since this element has
   no overflow: hidden of its own, the excess would spill past its box into the file-report
   zone beside it rather than clip — the trigger/counts zones are the ones built to
   absorb that pressure instead (flex: 0 1 auto; min-width: 0; overflow: hidden on both). */
.air-gauge {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  flex: 1 1 auto;
}

a.air-gauge {
  text-decoration: none;
  color: inherit;
  cursor: pointer;
  border-radius: 8px;
}

.air-gauge:focus-visible {
  outline: 2px solid var(--air-green);
  outline-offset: 2px;
}

.air-gauge__track {
  flex: 1 1 auto;
  /* 48px, not the original 16px: at 16px the track sat permanently at its floor in every
     real state (measured 16-25.5px regardless of score — a prior review found 9/10 vs 4/10
     differed by only ~13px of fill, not enough to read "the rank is the hero" by). Raising
     the floor above that natural equilibrium forces the browser's flex-shrink to actually
     clamp here and take the rest of the squeeze from zones 3/4 instead (both min-width: 0,
     built to absorb exactly this — see App.vue's .bar comment), which is the whole reason
     those two clip via ellipsis rather than the gauge ever needing to. */
  min-width: 48px;
  height: 8px;
  border-radius: 999px;
  background: var(--air-surface-2);
  overflow: hidden;
  position: relative;
}

.air-gauge__track--dashed {
  /* Wider floor than the filled track's 48px — this one carries no text of its own, so
     nothing but the row's other zones competes for its space, and at 48px it reads as a
     stub rather than an empty track. */
  min-width: 64px;
  background: repeating-linear-gradient(
    90deg,
    var(--air-text-muted) 0 6px,
    transparent 6px 12px
  );
  opacity: 0.4;
}

.air-gauge__fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--air-green-dim), var(--air-green));
  transform-origin: left;
}

/* width is set inline to its final value on first render (no JS-driven two-step —
   that would fight synchronous reads of the rendered width). The reveal animates via
   a transform keyframe instead, which is independent of the width value itself. */
.air-gauge__fill--animate {
  animation: air-gauge-fill-in 300ms ease-out;
}

@keyframes air-gauge-fill-in {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

/* design.md: "the score label never shrinks below its own content." flex-shrink: 0, not 1 —
   the track (flex: 1 1 auto, min-width 16px above) is the row's pressure absorber, not this.
   The bar's total realistic content (logo + track floor + this caption + the file-report
   trigger + the counts) fits comfortably inside the 360px frame without ever needing to
   shrink this below its content, so there's no clipping trade-off being made here in
   practice — this rule just makes that guarantee explicit instead of accidental. */
.air-gauge__caption {
  flex: 0 0 auto;
  overflow: hidden;
  white-space: nowrap;
  font-size: 12px;
  color: var(--air-text-muted);
  display: flex;
  gap: 6px;
  align-items: baseline;
}

.air-gauge__value {
  color: var(--air-text);
}

.air-gauge__of-ten {
  color: var(--air-text-muted);
}

.air-gauge--shimmer .air-gauge__measuring {
  animation: air-gauge-shimmer 1.4s ease-in-out infinite;
}

@keyframes air-gauge-shimmer {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}
</style>
