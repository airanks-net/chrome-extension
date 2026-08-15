<template>
  <div class="popup">
    <WhatsNew />
    <div class="bar">
      <LogoZone />

      <div v-if="unsupported" data-testid="unsupported-tile" class="tile tile--quiet">
        nothing to rank here
      </div>
      <div v-else-if="loading" data-testid="loading-skeleton" class="bar__skeleton">
        <span class="skeleton-block" /><span class="skeleton-block" /><span class="skeleton-block" />
      </div>
      <div v-else-if="offlineError" data-testid="offline-tile" class="tile tile--error">
        can't reach airanks.net right now
      </div>
      <div v-else-if="blockedMessage" data-testid="blocked-tile" class="tile tile--error">
        {{ blockedMessage }}
      </div>
      <div v-else-if="cooling && !data" data-testid="cooling-tile" class="tile tile--quiet">
        cooling down ❄️
      </div>
      <template v-else-if="data">
        <RankGauge
          :score="score"
          :tracked="tracked"
          :pending="pending"
          :percentile="percentile"
          :occurrences="occurrences"
          :hostname="hostname ?? undefined"
        />
        <FileReport
          :ai-files="aiFilesProp"
          :hostname="hostname ?? ''"
          :page-json-ld-types="pageJsonLdTypes"
          :summary="summaryProp"
          :summary-generated-at="summaryGeneratedAtProp"
          :dataset-version="datasetVersion"
        />
        <TheOthers
          :phrases-count="phrasesCount"
          :brands-count="brandsCount"
          :hostname="hostname ?? ''"
        />
      </template>
    </div>

    <MoreTools
      v-if="data && hostname"
      :hostname="hostname"
      :data="data"
      :dataset-version="datasetVersion"
      @refresh="void refreshNow()"
    />

  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { browser } from 'wxt/browser';
import LogoZone from './components/LogoZone.vue';
import WhatsNew from './components/WhatsNew.vue';
import RankGauge from './components/RankGauge.vue';
import FileReport from './components/FileReport.vue';
import TheOthers from './components/TheOthers.vue';
import MoreTools from './components/MoreTools.vue';
import { normalizeHostname } from '../../utils/hostname';
import { dataKey } from '../../utils/api';
import { extractJsonLdTypes } from '../../utils/jsonld';
import type { AirAiFiles, AirDomainPayload, LookupResult } from '../../utils/types';

const POLL_INTERVAL_MS = 5_000;
const POLL_MAX_ATTEMPTS = 6;

const hostname = ref<string | null>(null);
const tabId = ref<number | null>(null);

const data = ref<AirDomainPayload | null>(null);
const datasetVersion = ref<string | null>(null);
const pageJsonLdTypes = ref<string[] | null>(null);

const loading = ref(true);
const unsupported = ref(false);
const cooling = ref(false);
const offlineError = ref(false);
const blockedMessage = ref<string | null>(null);

const pollAttempts = ref(0);
let pollTimer: ReturnType<typeof setTimeout> | null = null;

const score = computed(() => data.value?.air_score ?? 0);
const tracked = computed(() => data.value?.tracked ?? false);
const pending = computed(() => data.value?.ai_files.status === 'pending');
const percentile = computed(() => data.value?.percentile ?? null);
const occurrences = computed(() => data.value?.occurrences ?? 0);
const phrasesCount = computed(() => data.value?.phrases_count ?? 0);
const brandsCount = computed(() => data.value?.brands_count ?? 0);
const summaryProp = computed(() => data.value?.summary ?? null);
const summaryGeneratedAtProp = computed(() => data.value?.summary_generated_at ?? null);
const aiFilesProp = computed<AirAiFiles | { status: 'pending' }>(() => data.value?.ai_files ?? { status: 'pending' });

function clearPollTimer() {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

// F8: while the backend is hydrating a never-seen domain's files, re-poll every 5s up to 6
// times, then give up quietly rather than spinning forever.
function schedulePoll() {
  if (pollAttempts.value >= POLL_MAX_ATTEMPTS) {
    return;
  }
  clearPollTimer();
  pollTimer = setTimeout(() => {
    pollAttempts.value += 1;
    void revalidate();
  }, POLL_INTERVAL_MS);
}

async function paintBadge(payload: AirDomainPayload) {
  if (tabId.value == null) return;
  try {
    await browser.runtime.sendMessage({
      kind: 'air:set-badge',
      tabId: tabId.value,
      score: payload.air_score,
      tracked: payload.tracked,
    });
  } catch {
    // Badge painting is best-effort — never let it turn a good lookup into an error state.
  }
}

function applyResult(result: LookupResult) {
  if (result.state === 'ok') {
    data.value = result.data;
    datasetVersion.value = result.datasetVersion;
    cooling.value = false;
    offlineError.value = false;
    blockedMessage.value = null;
    void paintBadge(result.data);
    if (result.data.ai_files.status === 'pending') {
      schedulePoll();
    } else {
      clearPollTimer();
      pollAttempts.value = 0;
    }
    return;
  }

  if (result.state === 'rate_limited') {
    cooling.value = true;
    return;
  }

  if (result.state === 'offline') {
    if (!data.value) {
      offlineError.value = true;
    }
    return;
  }

  if (result.state === 'blocked') {
    blockedMessage.value = result.message;
    return;
  }

  // 'unsupported' — the API agreeing with a client-side check that never fired (defensive).
  unsupported.value = true;
}

async function revalidate(bypassCache = false) {
  if (!hostname.value) return;
  let result: LookupResult;
  try {
    result = (await browser.runtime.sendMessage({
      kind: 'air:lookup',
      hostname: hostname.value,
      bypassCache,
    })) as LookupResult;
  } catch {
    result = { state: 'offline' };
  }
  applyResult(result);
  loading.value = false;
}

async function refreshNow() {
  loading.value = true;
  await revalidate(true);
}

async function fetchPageJsonLd() {
  if (tabId.value == null) {
    pageJsonLdTypes.value = [];
    return;
  }
  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: tabId.value },
      // extractJsonLdTypes must stay fully self-contained (see utils/jsonld.ts) — executeScript
      // serializes it via .toString() and runs it in the page with no closure over this scope.
      func: extractJsonLdTypes,
    });
    pageJsonLdTypes.value = injection?.result ?? [];
  } catch {
    // chrome://, the Web Store, and PDF viewer pages throw on executeScript — same
    // degraded, silent-empty state the old content-script message send used to produce.
    pageJsonLdTypes.value = [];
  }
}

async function init() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const normalized = tab?.url ? normalizeHostname(tab.url) : null;
  if (!normalized) {
    unsupported.value = true;
    loading.value = false;
    return;
  }

  hostname.value = normalized;
  tabId.value = tab?.id ?? null;

  void fetchPageJsonLd();

  // N3: paint instantly from the SW's session cache before the air:lookup round-trip resolves.
  const key = dataKey(normalized);
  const stored = await browser.storage.session.get(key);
  const envelope = stored[key] as { data: AirDomainPayload; datasetVersion: string | null } | undefined;
  if (envelope) {
    data.value = envelope.data;
    datasetVersion.value = envelope.datasetVersion;
    loading.value = false;
  }

  await revalidate();
}

onMounted(() => {
  void init();
});

onBeforeUnmount(() => clearPollTimer());
</script>

<style scoped>
.popup {
  /* 400px, not 360: the single-row bar's natural content measures ~376px in the flagship
     ranked state (logo 55 + gauge 90 + trigger 83 + counts 130 + gaps). At 360px both the
     trigger and the counts were silently CLIPPED by overflow:hidden — hidden, not fitting
     (final review, 2026-08-12, measured per-zone scrollWidth vs clientWidth). Chrome allows
     popups up to 800px; 400 fits every state with headroom and no truncation. */
  width: 400px;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--air-bg);
  color: var(--air-text);
  font-family: system-ui, sans-serif;
  font-size: 13px;
}

/* design.md feedback: one row, one centerline, roughly half the previous bar height.
   No wrapping at the 360px popup width — that's the overflow fix (see the e2e overflow
   regression assertion). align-items:center gives every zone a shared centerline; each
   zone's own component sizes itself (LogoZone stretches to the row's full height, the
   gauge flexes to fill whatever the fixed-width zones leave). */
.bar {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  /* Positioning context for FileReport.vue's dropdown panel (`right: 0` anchors to this
     element's own right edge, not the trigger's) — see that component's comment. */
  position: relative;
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
