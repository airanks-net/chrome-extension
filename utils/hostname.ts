// Mirrors the API's HostnameNormalizer (plans/api.md). Pure, no chrome.* calls.

const IPV4_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

export function normalizeHostname(rawUrl: string): string | null {
  const raw = rawUrl.trim();
  if (!raw) return null;

  // Bare "host[:port][/path]" input (no scheme) parses as a custom URL
  // scheme in the URL constructor, not a host — force https:// on it,
  // same as a pasted URL missing its scheme.
  let url: URL;
  try {
    url = new URL(SCHEME_RE.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  let hostname = url.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.startsWith('[') || IPV4_RE.test(hostname)) {
    return null;
  }

  if (hostname.startsWith('www.')) hostname = hostname.slice(4);

  // Mirrors the API's filter_var(FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)
  // + str_contains($raw, '.') gate: single-label hosts (intranet) and
  // trailing-dot FQDNs (example.com.) are unsupported, not just unranked.
  if (!hostname.includes('.') || hostname.endsWith('.')) return null;

  return hostname;
}
