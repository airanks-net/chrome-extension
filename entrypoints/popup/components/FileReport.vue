<template>
  <div
    ref="rootRef"
    class="air-file-report"
    :class="{ 'air-file-report--static-open': staticPanel && open }"
    @keydown="onKeydown"
  >
    <button
      ref="triggerRef"
      type="button"
      data-testid="file-report-trigger"
      class="air-file-report__trigger"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="open ? 'air-file-report-panel' : undefined"
      :aria-label="triggerAccessibleName"
      :title="triggerAccessibleName"
      @click="toggle"
    >
      <template v-if="checked">
        <span>llms.txt</span>
        <span>{{ checked.llms_txt ? '✅' : '❌' }}</span>
        <span v-if="otherPresentCount > 0" class="air-file-report__more">+{{ otherPresentCount }}</span>
      </template>
      <template v-else>
        <span class="air-file-report__spinner" aria-hidden="true" />
        <span class="air-file-report__checking">checking…</span>
      </template>
    </button>

    <div
      v-if="open"
      id="air-file-report-panel"
      ref="panelRef"
      tabindex="-1"
      data-testid="file-report-panel"
      class="air-file-report__panel"
      :class="{ 'air-file-report__panel--static': staticPanel }"
    >
      <!-- First thing the open panel shows: the road to the full domain report on the site. -->
      <a
        data-testid="full-observation-cta"
        class="air-file-report__cta"
        :href="`https://airanks.net/d/${hostname}`"
        target="_blank"
        rel="noopener"
      >Get Full Observation →</a>

      <template v-if="checked">
        <template v-for="row in rows" :key="row.label">
          <a
            v-if="row.type === 'link' && row.present"
            data-testid="file-row"
            :data-file-label="row.label"
            class="air-file-report__row air-file-report__row--present"
            :href="row.href"
            target="_blank"
            rel="noopener"
          >
            <span>{{ row.label }}</span>
            <span>✅</span>
            <span class="air-file-report__open-hint">↗</span>
          </a>
          <span
            v-else-if="row.type === 'link'"
            data-testid="file-row"
            :data-file-label="row.label"
            class="air-file-report__row air-file-report__row--absent"
          >
            <span>{{ row.label }}</span>
            <span>❌</span>
          </span>
          <span
            v-else
            data-testid="file-row"
            :data-file-label="row.label"
            class="air-file-report__row"
            :class="row.present ? 'air-file-report__row--present' : 'air-file-report__row--absent'"
          >
            <span>{{ row.label }}</span>
            <span>{{ row.present ? '✅' : '❌' }}</span>
            <span v-if="row.present" class="air-file-report__chips">
              <span v-for="type in row.types" :key="type" class="air-file-report__chip">{{ type }}</span>
            </span>
          </span>

          <div
            v-if="row.label === 'robots.txt' && checked.robots_ai_agents"
            class="air-file-report__robots-grid"
          >
            <span
              v-for="(verdict, bot) in checked.robots_ai_agents"
              :key="bot"
              :data-testid="`robots-verdict-${bot}`"
              class="air-file-report__robots-verdict"
              :aria-label="`${bot}: ${verdict}`"
            >
              {{ verdictSymbol(verdict) }} {{ bot }} {{ verdict }}
            </span>
          </div>
        </template>

        <details
          v-if="summary"
          data-testid="ai-summary"
          class="air-file-report__summary"
          :open="summaryOpen"
          @toggle="summaryOpen = ($event.target as HTMLDetailsElement).open"
        >
          <summary>🗣️ AI View</summary>
          <p class="air-file-report__summary-text">&ldquo;{{ summary }}&rdquo;</p>
          <p class="air-file-report__summary-date">— generated {{ shortDate(summaryGeneratedAt) }}</p>
        </details>

        <div data-testid="file-report-footer" class="air-file-report__footer">
          <!-- design-jury round 1: this dropdown used to duplicate the popup footer's own
               "checked Xh ago" stamp — two freshness sentences that could (and did) disagree
               by a couple hours depending on which fetch resolved last. The popup footer
               (App.vue) is now the ONE place that timestamp lives; this footer keeps only the
               dataset + docs identity it's actually the sole source for. -->
          <template v-if="datasetVersion">
            <!-- The observations label is about THIS domain's data, so it lands on the domain's
                 own report (/d/{host}) — it used to point at /methodology, which answers the
                 general question, not "what did you observe about this site". -->
            <a
              data-testid="file-report-dataset"
              class="air-file-report__docs-link"
              :href="`https://airanks.net/d/${hostname}`"
              target="_blank"
              rel="noopener"
              >{{ datasetVersion }}</a
            >
            ·
          </template>
          <a
            data-testid="file-report-docs-link"
            class="air-file-report__docs-link"
            href="https://airanks.net/docs"
            target="_blank"
            rel="noopener"
            >airanks.net/docs ↗</a
          >
        </div>
      </template>
      <template v-else>
        <div class="air-file-report__checking">
          <span class="air-file-report__spinner" aria-hidden="true" />
          checking files…
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { AirAiFiles } from '../../../utils/types';

const props = defineProps<{
  aiFiles: AirAiFiles | { status: 'pending' };
  hostname: string;
  pageJsonLdTypes: string[] | null;
  summary: string | null;
  summaryGeneratedAt: string | null;
  // design.md feedback: the dataset version tag was deleted from the bar (TheOthers.vue) —
  // it now lives only here, in the dropdown footer. Optional/nullable so the popup can pass
  // it once known without breaking mount before the lookup resolves.
  datasetVersion?: string | null;
  // Showcase-only: pin the dropdown (and its AI-summary sub-disclosure) open from the start,
  // and re-openable on demand via the exposed openPanel() below — no DOM reach-through into
  // a scoped class name required. The real popup never passes this (stays closed by default).
  defaultOpen?: boolean;
  // Showcase-only: the real popup's dropdown is an absolutely-positioned overlay (by design —
  // it must float above page content). The showcase pins a tile permanently open for
  // screenshots, so it renders the panel in normal flow instead, letting the tile card grow
  // to fit it rather than overflowing past the card's border.
  staticPanel?: boolean;
}>();

const open = ref(props.defaultOpen ?? false);
const summaryOpen = ref(props.defaultOpen ?? false);
const rootRef = ref<HTMLElement | null>(null);
const triggerRef = ref<HTMLButtonElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);

function toggle() {
  open.value = !open.value;
}
function close() {
  open.value = false;
}
function openPanel() {
  open.value = true;
  summaryOpen.value = true;
}
defineExpose({ openPanel });

function focusableRows(): HTMLElement[] {
  if (!panelRef.value) return [];
  return Array.from(panelRef.value.querySelectorAll<HTMLElement>('a[href]'));
}

// design.md ♿: Esc closes from anywhere in the disclosure, arrow keys navigate its rows.
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (open.value) {
      close();
      triggerRef.value?.focus();
    }
    return;
  }
  if (!open.value || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
  const rows = focusableRows();
  if (!rows.length) return;
  e.preventDefault();
  const idx = rows.indexOf(document.activeElement as HTMLElement);
  const delta = e.key === 'ArrowDown' ? 1 : -1;
  rows[(idx + delta + rows.length) % rows.length]?.focus();
}

function onDocumentMousedown(e: MouseEvent) {
  if (rootRef.value && !rootRef.value.contains(e.target as Node)) close();
}

watch(open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('mousedown', onDocumentMousedown);
    void nextTick(() => {
      (focusableRows()[0] ?? panelRef.value)?.focus();
    });
  } else {
    document.removeEventListener('mousedown', onDocumentMousedown);
  }
});

onBeforeUnmount(() => document.removeEventListener('mousedown', onDocumentMousedown));

const checked = computed<AirAiFiles | null>(() =>
  props.aiFiles.status === 'checked' ? (props.aiFiles as AirAiFiles) : null,
);

const otherPresentCount = computed(() => {
  const f = checked.value;
  if (!f) return 0;
  return [f.llms_full_txt, f.ai_txt, f.ai_plugin_json, f.sitemap_xml, f.robots_txt, f.json_ld].filter(
    Boolean,
  ).length;
});

type Row =
  | { type: 'link'; label: string; present: boolean; href: string }
  | { type: 'jsonld'; label: string; present: boolean; types: string[] };

const rows = computed<Row[]>(() => {
  const f = checked.value;
  if (!f) return [];
  const host = props.hostname;
  const pageTypes = props.pageJsonLdTypes ?? [];
  return [
    { type: 'link', label: 'llms.txt', present: f.llms_txt, href: `https://${host}/llms.txt` },
    { type: 'link', label: 'llms-full.txt', present: f.llms_full_txt, href: `https://${host}/llms-full.txt` },
    { type: 'link', label: 'ai.txt', present: f.ai_txt, href: `https://${host}/ai.txt` },
    {
      type: 'link',
      label: 'ai-plugin.json',
      present: f.ai_plugin_json,
      href: `https://${host}/.well-known/ai-plugin.json`,
    },
    { type: 'link', label: 'sitemap.xml', present: f.sitemap_xml, href: `https://${host}/sitemap.xml` },
    { type: 'link', label: 'robots.txt', present: f.robots_txt, href: `https://${host}/robots.txt` },
    { type: 'jsonld', label: 'JSON-LD (site)', present: f.json_ld, types: f.json_ld_types ?? [] },
    { type: 'jsonld', label: 'JSON-LD (this page)', present: pageTypes.length > 0, types: pageTypes },
  ];
});

function verdictSymbol(verdict: string): string {
  if (verdict === 'allowed') return '🟢';
  if (verdict === 'partial') return '🟡';
  return '🔴';
}

// design-jury round 1: the "llms.txt ✅ +3" trigger label stays visually as-is (owner's
// design), but a screen reader (or a sighted user's hover tooltip) needs an actual
// sentence — "+3" alone explains nothing out of visual context.
const triggerAccessibleName = computed(() => {
  const f = checked.value;
  if (!f) return 'File report: checking files — open details';
  const presence = f.llms_txt ? 'present' : 'missing';
  const extra =
    otherPresentCount.value > 0
      ? `, ${otherPresentCount.value} more AI file${otherPresentCount.value === 1 ? '' : 's'} detected`
      : '';
  return `File report: llms.txt ${presence}${extra} — open details`;
});

function shortDate(iso: string | null): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(iso));
}
</script>

<style scoped>
.air-file-report {
  /* Not a positioning context anymore — the panel below anchors to `.bar` (see its own
     comment) so it stays inside the popup frame regardless of where this trigger lands in
     the row, rather than to this element's own (variable) position.

     flex-shrink 0, deliberately: the trigger is an interactive control — clipping "+3" (or
     mid-glyph "llms.tx…") removes the affordance that tells users there IS a report. The
     2026-08-12 final review measured exactly that clip in the squeezed states (wide gauge
     captions like "not ranked yet" / "measuring…"). Zone 4 (.air-others) is the designated
     "give" zone per design.md §4 and truncates with a real ellipsis; this zone never gives.
     max-width still guards the pathological case (a zone wider than the whole popup). */
  flex: 0 0 auto;
  max-width: 100%;
}

/* Showcase-only (staticPanel + open): a pinned-open dropdown wants up to 300px
   (.air-file-report__panel's own min/max-width below), but this zone was measuring as
   little as 159px once flex-shrink squeezed it between the gauge and the counts — the
   base rule's `overflow: hidden` above then hard-clipped the panel mid-word (verified:
   "OAI-SearchBot allowed" rendered as "OA Searcl allowe"). flex-basis 100% forces this one
   flex item onto its own line — the showcase's `.bar` sets `flex-wrap: wrap` for exactly
   this — so the panel gets the tile's full width instead of a shrunk sliver, and
   `overflow: visible` drops the clip now that nothing needs clipping. The real popup never
   passes `staticPanel`, so it never gets this class; its single-line `.bar` and
   absolutely-positioned panel (anchored to `.bar`, not this element — see the panel's own
   comment) are untouched. */
.air-file-report--static-open {
  flex: 1 1 100%;
  min-width: 0;
  overflow: visible;
}

.air-file-report__trigger {
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  min-height: 24px;
  padding: 3px 6px;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: var(--air-surface-2);
  color: var(--air-text);
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
}

.air-file-report__trigger:focus-visible {
  outline: 2px solid var(--air-green);
}

.air-file-report__more {
  color: var(--air-text-muted);
}

.air-file-report__panel {
  position: absolute;
  top: 100%;
  /* Anchored to `.bar`'s own right edge (`.bar` is the nearest `position: relative`
     ancestor — see App.vue/showcase's .bar comment), not to this trigger's left edge. The
     trigger's horizontal position shifts with every other zone's content width (counts,
     gauge caption, …), so anchoring to IT and capping max-width can only ever be "safe in
     the cases someone thought to measure" — which is exactly how the previous 230px/336px
     pair still let the panel hang 20px off the popup's right edge in an unmeasured state.
     `.bar`'s right edge is fixed regardless of what's inside it, so right: 0 here is
     provably inside the frame for any content, not just the states someone tested. */
  right: 0;
  left: auto;
  min-width: 230px;
  max-width: 300px;
  background: var(--air-surface-2);
  border-radius: 8px;
  padding: 8px 0;
  display: flex;
  flex-direction: column;
  z-index: 10;
  /* design-jury round 1 (transitions §"Dropdown needs 100ms opacity+2px rise; instant appear
     reads unfinished"): the panel is v-if'd, so it's a fresh DOM node on every open — no JS
     enter/leave orchestration needed, the animation just plays on mount. tokens.css's global
     prefers-reduced-motion block already forces every animation-duration to 0.01ms
     extension-wide, so this needs no separate motion-safe guard of its own. */
  animation: air-file-report-panel-in 100ms ease-out;
}

@keyframes air-file-report-panel-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Showcase-only (staticPanel prop): render in normal flow instead of overlaying, so the
   card that hosts it grows to contain it — no manual padding-bottom guess, no overhang past
   the themed root, no risk of overlapping a neighbouring grid tile. */
.air-file-report__panel--static {
  position: static;
  z-index: auto;
}

.air-file-report__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 32px;
  padding: 4px 12px;
  color: var(--air-text);
  text-decoration: none;
}

.air-file-report__row--present {
  cursor: pointer;
}

.air-file-report__row--absent {
  color: var(--air-text-muted);
  cursor: default;
}

.air-file-report__row:focus-visible {
  outline: 2px solid var(--air-green);
}

.air-file-report__robots-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px 12px 8px 24px;
}

.air-file-report__chips {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.air-file-report__chip {
  font-size: 11px;
  background: var(--air-bg);
  color: var(--air-text-muted);
  border-radius: 4px;
  padding: 1px 6px;
}

.air-file-report__summary {
  padding: 8px 12px;
  border-top: 1px solid var(--air-bg);
  color: var(--air-text);
}

.air-file-report__summary-text {
  font-style: italic;
  color: var(--air-text-muted);
  max-height: 200px;
  overflow-y: auto;
  /* design-jury round 1 (transitions §"AI View 200px scroll needs top/bottom fade to signal
     overflow"): mask-image is applied to the element's own box, not its scrolled inner
     content, so this fade stays pinned to the bottom of the visible viewport regardless of
     scroll position — exactly the "there's more below" affordance a plain overflow:auto
     gives no visual hint of. Static, not an animation, so it needs no motion-safe guard. */
  mask-image: linear-gradient(to bottom, black calc(100% - 20px), transparent 100%);
  -webkit-mask-image: linear-gradient(to bottom, black calc(100% - 20px), transparent 100%);
}

.air-file-report__summary-date {
  color: var(--air-text-muted);
  font-size: 11px;
}

/* The one deliberate attention-grab in the whole popup: the road to the full domain report.
   The glow is a box-shadow pulse in the brand green — and it parks (static glow, no pulse)
   under prefers-reduced-motion, per the jury's standing a11y bar. */
.air-file-report__cta {
  display: block;
  margin: 2px 12px 10px;
  padding: 9px 12px;
  border-radius: 6px;
  background: var(--air-green);
  color: #04140c;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  text-align: center;
  text-decoration: none;
  box-shadow: 0 0 6px color-mix(in srgb, var(--air-green) 60%, transparent);
  animation: air-cta-glow 1.8s ease-in-out infinite;
}

.air-file-report__cta:hover,
.air-file-report__cta:focus-visible {
  background: color-mix(in srgb, var(--air-green) 85%, white);
  animation: none;
  box-shadow: 0 0 18px color-mix(in srgb, var(--air-green) 90%, transparent);
}

@keyframes air-cta-glow {
  0%, 100% { box-shadow: 0 0 5px color-mix(in srgb, var(--air-green) 45%, transparent); }
  50% { box-shadow: 0 0 18px color-mix(in srgb, var(--air-green) 85%, transparent); }
}

@media (prefers-reduced-motion: reduce) {
  .air-file-report__cta {
    animation: none;
    box-shadow: 0 0 12px color-mix(in srgb, var(--air-green) 65%, transparent);
  }
}

.air-file-report__footer {
  padding: 8px 12px 0;
  border-top: 1px solid var(--air-bg);
  color: var(--air-text-muted);
  font-size: 11px;
}

.air-file-report__docs-link {
  color: var(--air-text-muted);
}

.air-file-report__docs-link:hover {
  color: var(--air-green);
}

.air-file-report__docs-link:focus-visible {
  outline: 2px solid var(--air-green);
}

.air-file-report__checking {
  color: var(--air-text-muted);
  padding: 8px 12px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.air-file-report__panel:focus-visible {
  outline: 2px solid var(--air-green);
  outline-offset: -2px;
}

.air-file-report__spinner {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid var(--air-text-muted);
  border-top-color: var(--air-green);
  animation: air-file-report-spin 0.8s linear infinite;
}

@keyframes air-file-report-spin {
  to { transform: rotate(360deg); }
}
</style>
