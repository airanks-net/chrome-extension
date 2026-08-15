<script setup lang="ts">
// Settings page (design.md's advertised opt-in): the only place `tabs` is ever requested.
// The owner deliberately stripped popup chrome for this — see popup/App.vue — so the toggle
// lives here instead of inline in the popup bar.
import { onMounted, ref } from 'vue';
import { browser } from 'wxt/browser';

const enabled = ref(false);
const busy = ref(false);

async function syncFromGrantState(): Promise<void> {
  enabled.value = await browser.permissions.contains({ permissions: ['tabs'] });
}

onMounted(syncFromGrantState);

// permissions.request()/remove() only succeed when called synchronously from a user-gesture
// handler (Global Constraint: no other path may request `tabs`) — this @change handler IS that
// gesture, so no await may precede the call. Mirrors the real grant state afterward rather than
// trusting the checkbox's own click, since the browser's own permission prompt can be denied.
async function onToggle(event: Event): Promise<void> {
  const checkbox = event.target as HTMLInputElement;
  busy.value = true;
  try {
    if (checkbox.checked) {
      enabled.value = await browser.permissions.request({ permissions: ['tabs'] });
    } else {
      await browser.permissions.remove({ permissions: ['tabs'] });
      enabled.value = false;
    }
  } finally {
    busy.value = false;
    checkbox.checked = enabled.value;
  }
}
</script>

<template>
  <main class="options">
    <h1>AIR settings</h1>
    <label class="toggle">
      <input type="checkbox" :checked="enabled" :disabled="busy" @change="onToggle" />
      <span>Auto-badge the toolbar icon as you browse</span>
    </label>
    <p class="hint">
      Off by default. Turning this on grants the <code>tabs</code> permission so AIR can read your
      active tab's URL and paint its score on the toolbar icon automatically. Turn it off any time
      to revoke that permission.
    </p>
  </main>
</template>

<style scoped>
.options {
  max-width: 32rem;
  margin: 2rem auto;
  padding: 0 1.5rem;
  font-family: ui-sans-serif, system-ui, sans-serif;
  color: var(--air-text);
  background: var(--air-bg);
}

h1 {
  font-family: var(--air-font-display);
  font-size: 1.25rem;
}

.toggle {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.95rem;
}

.hint {
  margin-top: 0.75rem;
  font-size: 0.85rem;
  color: var(--air-text-muted);
}

code {
  color: var(--air-green);
}
</style>
