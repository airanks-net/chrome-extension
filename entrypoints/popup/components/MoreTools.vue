<template>
  <div class="more">
    <div class="more__actions">
      <button type="button" data-testid="refresh-now" class="more__btn" :disabled="refreshing" @click="refresh">
        {{ refreshing ? 'refreshing…' : 'refresh' }}
      </button>
      <button type="button" data-testid="export-json" class="more__btn" :disabled="!data" @click="exportJson">
        export
      </button>
      <button type="button" data-testid="history-toggle" class="more__btn" @click="showHistory = !showHistory; showCompare = false">
        history
      </button>
      <button type="button" data-testid="compare-toggle" class="more__btn" @click="showCompare = !showCompare; showHistory = false">
        compare
      </button>
    </div>

    <ul v-if="showHistory" data-testid="history-list" class="more__list">
      <li v-if="history.length === 0" class="more__empty">no lookups yet</li>
      <li v-for="row in history" :key="row.hostname + row.at">
        <a :href="`https://airanks.net/d/${row.hostname}`" target="_blank" rel="noopener">
          {{ row.hostname }}
          <span class="more__score">{{ row.tracked ? `${row.score}/10` : '–' }}</span>
        </a>
      </li>
    </ul>

    <form v-if="showCompare" data-testid="compare-form" class="more__compare" @submit.prevent="runCompare">
      <label class="more__hint" for="air-compare-hosts">hostnames, one per line (max 10)</label>
      <textarea id="air-compare-hosts" v-model="compareInput" data-testid="compare-input" rows="3" />
      <button type="button" data-testid="compare-run" class="more__btn" :disabled="comparing" @click="runCompare">
        {{ comparing ? 'looking up…' : 'look up' }}
      </button>
      <ul v-if="compareRows.length" data-testid="compare-results" class="more__list">
        <li v-for="row in compareRows" :key="row.raw">
          <a v-if="row.host" :href="`https://airanks.net/d/${row.host}`" target="_blank" rel="noopener">
            {{ row.host }}
            <span class="more__score">{{ row.scoreLabel }}</span>
          </a>
          <span v-else>{{ row.raw }} — skipped</span>
        </li>
      </ul>
    </form>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { browser } from 'wxt/browser';
import { payloadToJson } from '../../../utils/export';
import { listHistory, type HistoryEntry } from '../../../utils/history';
import { normalizeHostname } from '../../../utils/hostname';
import type { AirDomainPayload } from '../../../utils/types';

const props = defineProps<{
  hostname: string;
  data: AirDomainPayload | null;
  datasetVersion: string | null;
}>();

const emit = defineEmits<{ refresh: [] }>();

const refreshing = ref(false);
const showHistory = ref(false);
const showCompare = ref(false);
const history = ref<HistoryEntry[]>([]);
const compareInput = ref('');
const comparing = ref(false);
const compareRows = ref<Array<{ raw: string; host: string | null; scoreLabel: string }>>([]);

async function loadHistory() {
  history.value = await listHistory();
}

async function refresh() {
  refreshing.value = true;
  emit('refresh');
  refreshing.value = false;
  await loadHistory();
}

function exportJson() {
  if (!props.data) return;
  const blob = new Blob([payloadToJson(props.data, props.datasetVersion)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${props.data.hostname}.air.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function runCompare() {
  const raw = compareInput.value
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  comparing.value = true;
  try {
    const mapped = raw.map((line) => ({ raw: line, host: normalizeHostname(line) }));
    const hosts = mapped.map((row) => row.host).filter((h): h is string => h !== null);
    const results =
      hosts.length === 0
        ? {}
        : ((await browser.runtime.sendMessage({ kind: 'air:lookup-many', hostnames: hosts })) as Record<
            string,
            AirDomainPayload | null
          >);
    compareRows.value = mapped.map((row) => {
      if (!row.host) return { ...row, scoreLabel: 'skipped' };
      const hit = results[row.host] ?? results[row.raw] ?? null;
      if (!hit) return { ...row, scoreLabel: 'no data' };
      return { ...row, scoreLabel: hit.tracked ? `${hit.air_score}/10` : 'unranked' };
    });
    await loadHistory();
  } finally {
    comparing.value = false;
  }
}

onMounted(() => {
  void loadHistory();
});
</script>

<style scoped>
.more {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.more__actions {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.more__btn {
  appearance: none;
  border: 1px solid var(--air-border-hairline);
  background: var(--air-surface-2);
  color: var(--air-text-muted);
  border-radius: 4px;
  padding: 2px 7px;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.more__btn:focus-visible {
  outline: 2px solid var(--air-green);
}
.more__btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.more__list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 140px;
  overflow: auto;
}
.more__list a,
.more__list span {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 2px;
  color: var(--air-text);
  text-decoration: none;
  font-size: 12px;
}
.more__score {
  color: var(--air-green);
}
.more__empty,
.more__hint {
  color: var(--air-text-muted);
  font-size: 11px;
}
.more__compare {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.more__compare textarea {
  resize: vertical;
  background: var(--air-surface-2);
  color: var(--air-text);
  border: 1px solid var(--air-border-hairline);
  border-radius: 4px;
  font: inherit;
  font-size: 12px;
}
</style>
