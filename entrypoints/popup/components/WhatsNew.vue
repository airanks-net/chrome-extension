<template>
  <transition name="wn">
    <div v-if="show && release" class="wn" data-testid="whats-new" role="status">
      <div class="wn__head">
        <span class="wn__badge">NEW in {{ release.version }}</span>
        <button class="wn__close" aria-label="Dismiss what's new" @click="dismiss">✕</button>
      </div>
      <ul class="wn__list">
        <li v-for="(n, i) in release.notes" :key="i">{{ n }}</li>
      </ul>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { browser } from 'wxt/browser';
import { releaseFor, type Release } from '../changelog';

const STORE_KEY = 'lastSeenVersion';
const show = ref(false);
const release = ref<Release | null>(null);

onMounted(async () => {
  const current = browser.runtime.getManifest().version;
  let lastSeen: string | undefined;
  try {
    ({ [STORE_KEY]: lastSeen } = await browser.storage.local.get(STORE_KEY));
  } catch {
    return; // storage unavailable — never block the popup on the note
  }
  // First time we've ever recorded a version (fresh install, or the update that ships this
  // feature): just remember it, don't nag with notes for a version they can't have "missed".
  if (!lastSeen) {
    await browser.storage.local.set({ [STORE_KEY]: current });
    return;
  }
  if (lastSeen !== current) {
    release.value = releaseFor(current) ?? null;
    show.value = Boolean(release.value);
    if (!release.value) await browser.storage.local.set({ [STORE_KEY]: current });
  }
});

async function dismiss() {
  show.value = false;
  try {
    await browser.storage.local.set({ [STORE_KEY]: browser.runtime.getManifest().version });
  } catch { /* best-effort */ }
}
</script>

<style scoped>
.wn {
  margin: 0 0 8px;
  padding: 10px 12px;
  border: 1px solid var(--color-air, #5fbb1f);
  border-radius: 8px;
  background: color-mix(in srgb, var(--color-air, #5fbb1f) 10%, transparent);
}
.wn__head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.wn__badge {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
  color: var(--color-air, #5fbb1f);
}
.wn__close {
  border: 0; background: transparent; cursor: pointer; padding: 2px 4px; line-height: 1;
  color: var(--color-muted, #6b6b7b); font-size: 12px;
}
.wn__close:hover { color: var(--color-ink, #000); }
.wn__close:focus-visible { outline: 2px solid var(--color-air, #5fbb1f); outline-offset: 2px; border-radius: 3px; }
.wn__list { margin: 0; padding-left: 16px; }
.wn__list li { font-size: 12px; line-height: 1.45; color: var(--color-ink, #111); }
.wn__list li + li { margin-top: 3px; }
.wn-enter-active, .wn-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.wn-enter-from, .wn-leave-to { opacity: 0; transform: translateY(-4px); }
@media (prefers-reduced-motion: reduce) { .wn-enter-active, .wn-leave-active { transition: none; } }
</style>
