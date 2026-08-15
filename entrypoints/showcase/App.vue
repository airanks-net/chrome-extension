<template>
  <div class="showcase" :data-theme="theme">
    <header class="showcase__header">
      <h1>AIR Toolbar — Showcase</h1>
      <button type="button" data-testid="theme-toggle" class="showcase__theme-toggle" @click="toggleTheme">
        theme: {{ theme }}
      </button>
    </header>

    <div class="showcase__grid">
      <section
        v-for="tile in tiles"
        :key="tile.id"
        class="showcase__tile"
        :data-testid="`tile-${tile.id}`"
      >
        <h2 class="showcase__tile-label">{{ tile.label }}</h2>

        <div class="popup-frame">
          <div class="bar" :class="{ 'bar--panel-open': tile.kind === 'full' && !!tile.autoOpenFileReport }">
            <LogoZone />

            <div v-if="tile.kind === 'loading'" data-testid="loading-skeleton" class="bar__skeleton">
              <span class="skeleton-block" /><span class="skeleton-block" /><span class="skeleton-block" />
            </div>
            <div v-else-if="tile.kind === 'quiet'" class="tile tile--error">{{ tile.message }}</div>
            <template v-else-if="tile.kind === 'full'">
              <RankGauge v-bind="tile.gauge" />
              <FileReport
                v-bind="tile.fileReport"
                static-panel
                :default-open="!!tile.autoOpenFileReport"
                :ref="(el) => setFileReportRef(tile.id, el as RefTarget)"
              />
              <TheOthers v-bind="tile.others" />
            </template>
          </div>

        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, reactive, ref, watch } from 'vue';
// Imported here (not just from main.ts) so a direct `mount(App)` in component tests — which
// never runs main.ts — still loads the single-source tokens the theme toggle depends on.
import '../../assets/tokens.css';
import LogoZone from '../popup/components/LogoZone.vue';
import RankGauge from '../popup/components/RankGauge.vue';
import FileReport from '../popup/components/FileReport.vue';
import TheOthers from '../popup/components/TheOthers.vue';
import type { AirDomainPayload } from '../../utils/types';
import rankedFixture from '../../tests/fixtures/payload-ranked.json';
import zeroFixture from '../../tests/fixtures/payload-zero.json';
import pendingFixture from '../../tests/fixtures/payload-pending.json';

const RANKED = rankedFixture.data as AirDomainPayload;
const ZERO = zeroFixture.data as AirDomainPayload;
const PENDING = pendingFixture.data as AirDomainPayload;
// No dedicated "ranked-4" fixture exists (Task 1's fixture set is ranked/zero/pending/blocked-bots) —
// derive one from the ranked fixture rather than adding a new fixture file outside this task's scope.
const RANKED_FOUR: AirDomainPayload = { ...RANKED, air_score: 4, percentile: 0.4123, occurrences: 96 };
// design.md's "No data" row is explicit that Zone 3 stays LIVE even at score 0 ("files still
// checked!") — the zero fixture's ai_files.status is contractually 'pending' (plan §2), which
// makes the zero tile render identically to the hydrating tile. Derive a variant with the same
// zero score but genuinely *checked* (all-absent) files, so the two states read as distinct.
const ZERO_CHECKED: AirDomainPayload = {
  ...ZERO,
  ai_files: {
    status: 'checked',
    llms_txt: false,
    llms_full_txt: false,
    ai_txt: false,
    ai_plugin_json: false,
    sitemap_xml: false,
    robots_txt: false,
    robots_ai_agents: null,
    json_ld: false,
    json_ld_types: null,
    checked_at: '2026-08-10T00:00:00+00:00',
  },
};

interface FullTile {
  id: string;
  label: string;
  kind: 'full';
  gauge: {
    score: number;
    tracked: boolean;
    pending: boolean;
    percentile: number | null;
    occurrences: number;
    hostname: string;
  };
  fileReport: {
    aiFiles: AirDomainPayload['ai_files'];
    hostname: string;
    pageJsonLdTypes: string[] | null;
    summary: string | null;
    summaryGeneratedAt: string | null;
    datasetVersion: string | null;
  };
  others: {
    phrasesCount: number;
    brandsCount: number;
    hostname: string;
  };
  autoOpenFileReport?: boolean;
}

interface QuietTile {
  id: string;
  label: string;
  kind: 'quiet';
  message: string;
}

interface LoadingTile {
  id: string;
  label: string;
  kind: 'loading';
}

type Tile = FullTile | QuietTile | LoadingTile;

function tileFromPayload(
  id: string,
  label: string,
  payload: AirDomainPayload,
  extra: Partial<Pick<FullTile, 'autoOpenFileReport'>> = {},
): FullTile {
  return {
    id,
    label,
    kind: 'full',
    gauge: {
      score: payload.air_score,
      tracked: payload.tracked,
      pending: payload.ai_files.status === 'pending',
      percentile: payload.percentile,
      occurrences: payload.occurrences,
      hostname: payload.hostname,
    },
    fileReport: {
      aiFiles: payload.ai_files,
      hostname: payload.hostname,
      // design.md §3's own worked example — only the file-report-open tile pins this (via
      // autoOpenFileReport below), so it's the one the jury actually sees the "this page" JSON-LD
      // row and chips render for, rather than always showing the ❌/empty null case.
      pageJsonLdTypes: extra.autoOpenFileReport ? ['Review', 'FAQPage'] : null,
      summary: payload.summary,
      summaryGeneratedAt: payload.summary_generated_at,
      datasetVersion: 'v-cobalt',
    },
    others: {
      phrasesCount: payload.phrases_count,
      brandsCount: payload.brands_count,
      hostname: payload.hostname,
    },
    ...extra,
  };
}

// design.md §🎭's six state rows, one tile each, plus ranked-4 and the File Report open state
// the jury needs to see expanded.
const tiles: Tile[] = [
  { id: 'loading', label: 'loading (skeleton)', kind: 'loading' },
  tileFromPayload('ranked-9', 'ranked · 9 / 10', RANKED),
  tileFromPayload('ranked-4', 'ranked · 4 / 10', RANKED_FOUR),
  tileFromPayload('zero', 'zero — not ranked yet', ZERO_CHECKED),
  tileFromPayload('pending', 'hydrating (pending)', PENDING),
  {
    id: 'offline',
    label: 'offline / api down — no cache',
    kind: 'quiet',
    message: "can't reach airanks.net right now",
  },
  tileFromPayload('offline-cached', 'offline / api down — cached', RANKED),
  tileFromPayload('rate-limited', 'rate-limited (cached)', RANKED),
  tileFromPayload('file-report-open', 'file report — open', RANKED, { autoOpenFileReport: true }),
];

const theme = ref<'dark' | 'light'>('dark');
function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
}

// tokens.css's palette only lives behind `:root[data-theme]` — set it on the actual document
// root (not just the .showcase div) or the CSS attribute selector never matches and every tile
// silently falls back to whatever the OS prefers instead of the toggle's choice.
watch(
  theme,
  (value) => {
    document.documentElement.dataset.theme = value;
  },
  { immediate: true },
);

type RefTarget = { openPanel: () => void } | null;
const fileReportRefs = reactive<Record<string, RefTarget>>({});
function setFileReportRef(id: string, el: RefTarget) {
  fileReportRefs[id] = el;
}

function openPinnedTiles() {
  for (const tile of tiles) {
    if (tile.kind === 'full' && tile.autoOpenFileReport) {
      fileReportRefs[tile.id]?.openPanel();
    }
  }
}

onMounted(async () => {
  await nextTick();
  openPinnedTiles();
});

// The theme toggle's own click is a "mousedown outside the FileReport root", which the
// dropdown correctly treats as a close request (design.md ♿, and correct behavior for the
// real popup) — re-open the pinned tile on the next tick so the light-theme screenshot of the
// expanded dropdown doesn't require a manual re-click.
watch(theme, async () => {
  await nextTick();
  openPinnedTiles();
});
</script>

<style scoped>
.showcase {
  background: var(--air-bg);
  color: var(--air-text);
  font-family: system-ui, sans-serif;
  min-height: 100vh;
  padding: 24px;
}

.showcase__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.showcase__theme-toggle {
  background: var(--air-surface-2);
  color: var(--air-text);
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 6px 12px;
  cursor: pointer;
}

.showcase__theme-toggle:focus-visible {
  outline: 2px solid var(--air-green);
}

.showcase__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
  gap: 20px;
  align-items: start;
}

.showcase__tile {
  border: 1px solid var(--air-surface-2);
  border-radius: 10px;
  padding: 12px;
}

.showcase__tile-label {
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--air-text-muted);
  margin: 0 0 10px;
}

.popup-frame {
  width: 400px; /* keep identical to popup/App.vue .popup — see its width comment */
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--air-bg);
  color: var(--air-text);
  font-size: 13px;
}

/* Mirrors popup/App.vue's .bar (see its comment) — the showcase renders the same real
   components at the same 400px width, so the single-row/no-wrap contract has to hold here
   too. Final review 2026-08-12 caught the previous version applying flex-wrap to EVERY
   tile "for the pinned-open panel", which silently converted horizontal overflow into a
   second row on 6 of 9 tiles — misrepresenting the shipped design on the exact page the
   jury reviews AND making the scrollWidth overflow check unfailable. Wrap is now scoped to
   the ONE tile whose FileReport panel is pinned open (`.bar--panel-open`), where
   `.air-file-report--static-open`'s flex-basis:100% legitimately needs its own line. */
.bar {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  position: relative;
}

.bar--panel-open {
  flex-wrap: wrap;
}

.bar__skeleton {
  flex: 1;
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 24px;
}

.skeleton-block {
  flex: 1;
  height: 14px;
  border-radius: 4px;
  background: var(--air-surface-2);
}

.tile {
  flex: 1;
  min-height: 24px;
  display: flex;
  align-items: center;
  color: var(--air-text-muted);
}

.tile--error {
  color: var(--air-red);
}

</style>
