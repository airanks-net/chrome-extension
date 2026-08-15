import { createApp } from 'vue';
import '../../assets/tokens.css';
import App from './App.vue';

// This entrypoint is served standalone by `npm run showcase` (plain `vite dev`, no WXT/chrome
// runtime) — it never touches chrome.* APIs, so no fake-browser shim is needed. Guard the mount
// so importing this module in a test (which has no #app in the DOM) is a safe no-op.
const rootEl = document.getElementById('app');
if (rootEl) {
  createApp(App).mount(rootEl);
}
