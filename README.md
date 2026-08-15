# 🧰 AIR Toolbar

> **What is AIR?** **AIR** (Artificial Intelligence Ranking) by **airanks** makes **AI optimization**
> visible — a 0–10 score showing how discoverable and cited a site is inside AI-generated answers.
> See any site's **AI Rank** free at **[airanks.net](https://airanks.net)**; this repo is the
> browser toolbar for it — **[airanks.net/toolbar](https://airanks.net/toolbar)**.

This is a Chrome **Manifest V3** extension (built with **[WXT](https://wxt.dev)** + **Vue 3** +
TypeScript) that puts a live AIR reading one click away: click the toolbar icon on any site and see
its rank, its `llms.txt`/`ai.txt`/robots AI-crawler posture, and who it's cited alongside — all
without leaving the page.

![status](https://img.shields.io/badge/status-built%2C%20not%20submitted-orange) ![platform](https://img.shields.io/badge/platform-Chrome%20MV3-4285F4) ![stack](https://img.shields.io/badge/stack-WXT%20%2B%20Vue%203%20%2B%20TS-42b883) ![license](https://img.shields.io/badge/license-MIT-blue) ![auth](https://img.shields.io/badge/auth-anonymous%20by%20default-success)

---

## 🗺️ Contents

| | | |
|---|---|---|
| [🎯 What it does](#-what-it-does) | [🏗️ Architecture](#️-architecture) | [🚀 Dev quickstart](#-dev-quickstart) |
| [📦 Layout](#-project-layout) | [🧪 Tests](#-tests) | [📮 API & auth](#-api--auth) |
| [🔐 Privacy & permissions](#-privacy--permissions) | [🎭 Showcase page](#-showcase-page) | [🌐 More AIR clients](#-more-air-clients) |

---

## 🎯 What it does

Click the toolbar icon on any site and get, in one popup:

| Feature | What you see |
|---|---|
| 🟢 **AIR rank** | An `x / 10` gauge with percentile + occurrences. An unranked site renders an honest dashed "not ranked yet" state — never a lying `0`-fill |
| 🗂️ **File Report** | Presence of `llms.txt`, `llms-full.txt`, `ai.txt`, `ai-plugin.json`, `sitemap.xml`, `robots.txt` — click any present file to open it |
| 🤖 **Per-bot verdicts** | 🟢 allowed / 🟡 partial / 🔴 blocked, read from `robots.txt`, for the AI crawlers `robots_ai_agents` tracks |
| 🏷️ **JSON-LD rows** | Two rows — the site's declared `@type`s and this exact page's (extracted live from the DOM) |
| 🗣️ **AI View** | A collapsible disclosure showing the LLM's own written description of the domain, verbatim |
| 🔢 **Linked counts** | `N phrases · N brands`, each a live link out to that domain's page on airanks.net |
| 🔁 **Refresh / export / history / compare** | Force a fresh (non-cached) lookup, export the current result as JSON, browse your last 20 local lookups, or compare up to 10 hostnames at once |
| ⌨️ **Omnibox** | Type `air ` in the address bar to search domains/brands/phrases without opening the popup |
| 🏷️ **Optional badge** | Opt-in toolbar badge that keeps the score visible as you browse — the `tabs` permission it needs is never requested until you turn it on in Settings |
| 🆕 **What's new** | A small dismissible note in the popup after each update, sourced from `entrypoints/popup/changelog.ts` — no network, no new permissions |

---

## 🏗️ Architecture

All network traffic funnels through the service worker — the popup only ever talks to it via
`runtime.sendMessage`; the service worker owns the ETag cache and 429 cooldown. JSON-LD extraction
uses `browser.scripting.executeScript` on the active tab — an on-demand injection, not a persistent
content script.

```mermaid
flowchart LR
    subgraph Page["🌐 Web Page"]
        JSONLd["JSON-LD<br/>(queried via executeScript)"]
    end

    subgraph Popup["🖼️ Popup (Vue)"]
        App["App.vue\nstate machine"]
        RG["RankGauge"]
        FR["FileReport"]
        TO["TheOthers"]
        MT["MoreTools\nrefresh · export · history · compare"]
        App --> RG & FR & TO & MT
    end

    subgraph SW["⚙️ Service Worker"]
        BG["background.ts\nmessage router + omnibox"]
        API["utils/api.ts\nETag cache · 429 cooldown"]
        Badge["utils/badge.ts\nscore → badge"]
        Hist["utils/history.ts\nlocal lookup log"]
        BG --> API
        BG --> Badge
        API --> Hist
    end

    API -->|"GET /api/v1/domains/{hostname}"| Backend[("airanks.net API")]

    App -->|"air:lookup / air:search / air:lookup-many"| BG
    App -->|"executeScript"| JSONLd
    BG -->|"LookupResult"| App
    JSONLd -->|"types: string[]"| App
    BG -->|"air:set-badge"| Chrome["chrome.action"]
```

### 🔁 Sequence: opening the popup on a never-seen domain

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant P as Popup (App.vue)
    participant SW as Service Worker
    participant API as airanks.net API
    participant Page as Page (executeScript)

    U->>P: clicks toolbar icon
    P->>P: render from chrome.storage.session cache (if any)
    P->>SW: air:lookup { hostname }
    SW->>API: GET /api/v1/domains/{hostname}
    API-->>SW: 200 { air_score, ai_files.status: "pending", ... }
    SW-->>P: LookupResult { state: 'ok' }
    P->>Page: executeScript (JSON-LD extractor)
    Page-->>P: { types: [...] }
    P->>SW: air:set-badge
    Note over P,SW: (if auto-badge is on)
    SW-->>P: ai_files.status: "checked" (server hydrates async)
    P->>U: full File Report renders
```

**Only one host is ever contacted:** `https://*.airanks.net/*` (`host_permissions`, locked in
`wxt.config.ts`). MV3's `host_permissions` model enforces that at the platform level, not just in
application code.

---

## 🚀 Dev quickstart

```bash
git clone <this repo>
cd chrome-extension
npm install
```

| Command | Does |
|---|---|
| `npm run dev` | wxt dev server — load unpacked for live iteration |
| `npm run dev:firefox` | same, targeting Firefox |
| `npm run build` | `wxt build` → `.output/chrome-mv3/` |
| `npm run build:firefox` | `wxt build -b firefox` |
| `npm test` | `vue-tsc --noEmit && vitest run` — type check + unit + component |
| `npm run test:watch` | vitest in watch mode |
| `npm run e2e` | Playwright, real unpacked extension + mocked API |
| `npm run showcase` | standalone Vite dev server, every popup state on one page |
| `npm run zip` | `wxt zip` → store-submittable artifact |
| `npm run zip:firefox` | same, for Firefox |

### Loading it as an unpacked extension

```bash
npm run build
# chrome://extensions → Developer mode → Load unpacked → .output/chrome-mv3/
```

---

## 📦 Project layout

```
chrome-extension/
├── wxt.config.ts              # manifest: permissions, icons, name, omnibox keyword
├── assets/
│   ├── tokens.css              # design tokens (dark default + light override)
│   └── icon/                   # source SVG mark
├── entrypoints/
│   ├── background.ts           # SW: message router, API client, badge painter, omnibox
│   ├── popup/                  # App.vue + LogoZone/RankGauge/FileReport/TheOthers/MoreTools/WhatsNew
│   ├── options/                 # Settings page — the only place the `tabs` permission is requested
│   └── showcase/                 # unlisted page: every popup state side-by-side
├── utils/
│   ├── types.ts                  # AirDomainPayload & friends
│   ├── hostname.ts                # normalizeHostname()
│   ├── jsonld.ts                   # JSON-LD DOM query logic (inlined in executeScript)
│   ├── api.ts                       # swFetchDomain() / swSearch() / swLookupMany() — SW-only
│   ├── badge.ts                      # scoreToBadge()
│   ├── history.ts                     # bounded local lookup history (chrome.storage.local)
│   └── export.ts                       # payloadToJson() / payloadToMarkdown()
└── tests/
    ├── fixtures/                       # payload-{ranked,zero,pending,blocked-bots}.json
    ├── unit/                            # pure-function specs
    ├── component/                        # Vue component specs
    └── e2e/                                # Playwright, real unpacked extension
```

---

## 🧪 Tests

| Layer | Runner | Files | What it proves |
|---|---|---|---|
| **Type check** | `vue-tsc --noEmit` | — | strict TS, no `any` in exported signatures |
| **Unit** | Vitest | 9 spec files — `hostname`, `jsonld`, `api`, `badge`, `background`, `history`, `export`, `manifest`, `fixtures` | pure logic: hostname normalization, ETag cache, 429 cooldown, message routing, manifest permission lockdown |
| **Component** | Vitest + `@vue/test-utils` + happy-dom | 7 spec files — `app`, `rank-gauge`, `file-report`, `the-others`, `more-tools`, `options`, `showcase` | popup states, a11y (`role="meter"`, `aria-expanded`, Esc-to-close), keyboard row nav |
| **E2E** | Playwright, real unpacked `.output/chrome-mv3` | 3 spec files — `extension`, `overflow`, `showcase-overflow` | mocked API through a real browser: gauge meter, File Report links, ETag cache hit on second open, 429 cooling-down UI, zero layout clipping at 400px |

```bash
npm test    # type check + unit + component
npm run e2e # Playwright suite, real unpacked extension
```

---

## 📮 API & auth

Consumes the shared AIR API — same contract every AIR client speaks (this toolbar, the CLIs, the
SDKs). Base URL defaults to `https://airanks.net/api/v1`, overridable at build time via the
`WXT_API_BASE` environment variable.

```ts
interface AirDomainPayload {
  hostname: string; tracked: boolean;
  air_score: number; percentile: number | null; occurrences: number;
  phrases_count: number; brands_count: number;
  summary: string | null;              // AI View — the LLM's own description
  summary_generated_at: string | null;
  ai_files: AirAiFiles | { status: 'pending' };
  scores_computed_at: string | null;
}
```

`GET /api/v1/domains/{hostname}` — always 200 for a valid host; `ai_files.status: "pending"` on
first sight of a domain means the server is hydrating it, so the popup polls again. `GET
/api/v1/search?q=` powers the compare/search paths. Full shape mirrored verbatim in `utils/types.ts`.

### 🔐 Shared authentication

Every AIR client — this toolbar, the CLIs, the SDKs — resolves credentials the **same** way, so
one login works everywhere:

1. **`AIR_API_KEY`** env var, if set — always wins.
2. else **`~/.config/air/auth.json`** (written by `air login` in any client).
3. else **anonymous** — no token, no login required.

This toolbar runs entirely in the third state: it's a browser extension, so it makes anonymous,
hostname-only requests with no key and no login flow of its own. The shared-auth chain above is
what makes an `air login` done in a CLI carry over to the *other* AIR clients — it's documented
here so the toolbar's zero-auth behavior reads as "consistent with the family," not "missing a
feature."

---

## 🔐 Privacy & permissions

**Hostname only. Nothing else ever leaves the browser.** No path, query string, page title, or
page content is sent anywhere.

| Permission | Why | Scope |
|---|---|---|
| `activeTab` | read the current tab's hostname when the popup opens | granted on user click, no prompt |
| `storage` | cache the last lookup so the popup renders instantly on reopen, and keep local history | session storage (ETag + response) / local storage (history) |
| `scripting` | extract JSON-LD `@type` metadata from the page | via `browser.scripting.executeScript`, no persistent script |
| `tabs` *(optional)* | auto-update the badge as you browse | **off by default** — requested only from a user gesture on the Settings/options page |
| `host_permissions: https://*.airanks.net/*` | the one server this extension ever talks to | wildcard scope, nothing broader |

---

## 🎭 Showcase page

`entrypoints/showcase/` renders every popup state — ranked (high/mid score), zero, pending,
offline, rate-limited, File Report open, both themes — on one page, so design review and Chrome
Web Store screenshots come from a single deterministic source instead of hand-triggering states in
a live popup.

```bash
npm run showcase   # vite dev server
# or, from a built extension:
# chrome-extension://<id>/showcase.html
```

---

## 🌐 More AIR clients

Same API, same shared login, different surface. Part of the `airanks-oss` family:

| Client | What it is |
|---|---|
| `node-cli` | Reference `air` CLI — zero runtime dependencies |
| `rust-cli` | `air` reimplemented in Rust |
| `go-cli` | `air` reimplemented in Go |
| `composer-package` | PHP library (`airanks-net/api-client`) for the same authenticated API |
| `js-sdk` / `python-sdk` | Language SDKs for the AIR API |
| `mcp-server` | Puts AIR lookups behind an MCP server for agents |
| `agent-toolkit`, `acp-agent`, `acp-zed`, `claude-skills` | Agent/IDE integrations |

- **AIR rankings & search:** [airanks.net](https://airanks.net)
- **This toolbar's landing page:** [airanks.net/toolbar](https://airanks.net/toolbar)

---

## 📜 License

MIT — see [LICENSE](./LICENSE).

---

<sub>Built with WXT, Vue 3, and a healthy fear of Manifest V3's CORS model. 🟢</sub>
