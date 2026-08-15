import { describe, expect, it } from 'vitest';
import { normalizeHostname } from '../../utils/hostname';

describe('normalizeHostname', () => {
  it('lowercases, strips www., and drops path/query', () => {
    expect(normalizeHostname('https://www.WireCutter.com/reviews?x=1')).toBe('wirecutter.com');
  });

  it('punycode-encodes internationalized hostnames', () => {
    expect(normalizeHostname('münchen.de')).toBe('xn--mnchen-3ya.de');
  });

  it('rejects chrome:// pages', () => {
    expect(normalizeHostname('chrome://extensions')).toBeNull();
  });

  it('rejects raw IPv4 addresses', () => {
    expect(normalizeHostname('http://192.168.1.10')).toBeNull();
  });

  it('rejects localhost', () => {
    expect(normalizeHostname('localhost:3000')).toBeNull();
  });

  it('rejects file:// urls', () => {
    expect(normalizeHostname('file:///x')).toBeNull();
  });

  it('rejects unparseable input', () => {
    expect(normalizeHostname('not a url at all ///')).toBeNull();
  });

  it('rejects single-label hosts (no TLD) like intranet names', () => {
    expect(normalizeHostname('http://intranet/')).toBeNull();
  });

  it('rejects trailing-dot FQDNs', () => {
    expect(normalizeHostname('https://example.com.')).toBeNull();
  });

  it('parses a bare host:port with no scheme', () => {
    expect(normalizeHostname('rtings.com:443')).toBe('rtings.com');
    expect(normalizeHostname('example.com:8080')).toBe('example.com');
  });
});
