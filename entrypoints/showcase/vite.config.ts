import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// `npm run showcase` runs `vite dev entrypoints/showcase` — vite resolves its config file
// relative to that root, not the package root, so vite.config.ts has to live here (not
// alongside vitest.config.ts) or the dev server 500s on every .vue import.
export default defineConfig({
  plugins: [vue()],
});
