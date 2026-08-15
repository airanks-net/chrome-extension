// style-probe.mjs <url> — dump a page's rendered style fingerprint as JSON.
// Run from toolbar/extension so playwright-core resolves.
import { chromium } from 'playwright-core';

const url = process.argv[2];
if (!url) { console.error('usage: node style-probe.mjs <url>'); process.exit(2); }

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 120)); });
await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
await page.waitForTimeout(1800);

const data = await page.evaluate(() => {
  const cs = (el, props) => {
    if (!el) return null;
    const c = getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, c[p]]));
  };
  const first = (sel) => document.querySelector(sel);
  const h1 = first('h1');
  const h2 = first('h2');
  const links = [...document.querySelectorAll('a')].map((a) => a.getAttribute('href') || '');
  return {
    title: document.title,
    canonical: first('link[rel=canonical]')?.href ?? null,
    body: cs(document.body, ['fontFamily', 'backgroundColor', 'color']),
    h1: h1 ? { text: h1.textContent.trim().slice(0, 60), ...cs(h1, ['fontFamily', 'fontSize', 'fontWeight', 'color', 'textTransform']) } : null,
    h2: h2 ? { text: h2.textContent.trim().slice(0, 40), ...cs(h2, ['fontFamily', 'fontSize', 'fontWeight', 'color', 'textTransform']) } : null,
    hasHeader: !!first('[data-testid="main-header"], header'),
    hasFooter: !!first('footer'),
    footerLinkCount: document.querySelectorAll('footer a').length,
    llmGuideLinked: links.some((h) => h.includes('llm-web-indexing-files')),
    cardCount: document.querySelectorAll('[class*="border-[3px]"]').length,
    eyebrowCount: document.querySelectorAll('.eyebrow').length,
    monoCount: document.querySelectorAll('.mono').length,
    greenEls: document.querySelectorAll('[class*="ledger-green"]').length,
    containerWidths: [...new Set([...document.querySelectorAll('main, [class*="max-w-"]')].slice(0, 8)
      .map((e) => [...e.classList].filter((c) => c.startsWith('max-w-')).join(' ')).filter(Boolean))],
    overflowX: document.documentElement.scrollWidth > innerWidth,
    slogan: document.body.innerText.includes('The Authoritative Rankings for AI Web Content')
      || document.body.innerText.includes('THE AUTHORITATIVE RANKINGS FOR AI WEB CONTENT'),
  };
});
data.consoleErrors = consoleErrors.slice(0, 5);
data.url = url;
console.log(JSON.stringify(data));
await browser.close();
