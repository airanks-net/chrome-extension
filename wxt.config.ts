import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-vue'],
  manifest: {
    name: 'AIR — AI Visibility Rank',
    description: "AIR by airanks — AI optimization: see any site's AI Rank, its LLM/AI files, and who AI cites it alongside.",
    minimum_chrome_version: '110',
    permissions: ['activeTab', 'storage', 'scripting'],
    optional_permissions: ['tabs'],
    host_permissions: ['https://*.airanks.net/*'],
    omnibox: { keyword: 'air' },
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
  },
});
