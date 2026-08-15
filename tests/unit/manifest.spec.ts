import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { MatchPattern } from '@webext-core/match-patterns';

// Global Constraints: permissions are LOCKED — activeTab + storage + scripting, optional
// tabs, host_permissions https://*.airanks.net/* only, minimum_chrome_version 110, and no
// content_scripts (JSON-LD extraction is on-demand via scripting.executeScript, not an
// all-urls content script). Nothing broader, ever.
const manifestPath = join(__dirname, '../../.output/chrome-mv3/manifest.json');

beforeAll(() => {
  // Always rebuild — a stale .output/ would let a widened wxt.config.ts pass silently.
  // A cold run measures ~14s; vitest's default hookTimeout is 10s, which flakes this suite
  // red on any clean checkout or CI cache miss even though nothing is actually broken.
  execSync('npx wxt build', { cwd: join(__dirname, '../..'), stdio: 'inherit' });
}, 30_000);

describe('built manifest permissions', () => {
  it('contains exactly the locked permission set', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.minimum_chrome_version).toBe('110');
    expect(manifest.permissions).toEqual(expect.arrayContaining(['activeTab', 'storage', 'scripting']));
    expect(manifest.permissions).toHaveLength(3);
    expect(manifest.optional_permissions).toEqual(['tabs']);
    expect(manifest.host_permissions).toEqual(['https://*.airanks.net/*']);
    expect(manifest.omnibox).toEqual({ keyword: 'air' });
  });

  it('has no content_scripts — JSON-LD extraction is on-demand via scripting.executeScript', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));

    expect(manifest.content_scripts).toBeUndefined();
  });

  it('the widened host_permissions pattern matches the apex domain, subdomains, and nothing else', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
    const pattern = new MatchPattern(manifest.host_permissions[0]);

    expect(pattern.includes('https://airanks.net/api/v1/domains/wirecutter.com')).toBe(true);
    expect(pattern.includes('https://api.airanks.net/v1')).toBe(true);
    expect(pattern.includes('https://evilairanks.net/')).toBe(false);
    expect(pattern.includes('http://airanks.net/')).toBe(false);
  });
});
