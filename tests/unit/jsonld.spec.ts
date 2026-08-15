import { describe, expect, it } from 'vitest';
import { extractJsonLdTypes } from '../../utils/jsonld';

function withScripts(blocks: string[]) {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  blocks.forEach((json) => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = json;
    document.head.appendChild(script);
  });
}

describe('extractJsonLdTypes', () => {
  it('returns [] when there are no JSON-LD blocks', () => {
    withScripts([]);
    expect(extractJsonLdTypes()).toEqual([]);
  });

  it('reads @type across multiple script blocks', () => {
    withScripts([
      JSON.stringify({ '@type': 'Organization' }),
      JSON.stringify({ '@type': 'WebSite' }),
    ]);
    expect(extractJsonLdTypes().sort()).toEqual(['Organization', 'WebSite'].sort());
  });

  it('flattens @graph blocks', () => {
    withScripts([
      JSON.stringify({ '@graph': [{ '@type': 'Organization' }, { '@type': 'WebSite' }] }),
    ]);
    expect(extractJsonLdTypes().sort()).toEqual(['Organization', 'WebSite'].sort());
  });

  it('handles array-valued @type', () => {
    withScripts([JSON.stringify({ '@type': ['Product', 'Thing'] })]);
    expect(extractJsonLdTypes().sort()).toEqual(['Product', 'Thing'].sort());
  });

  it('tolerates invalid JSON blocks and still reads the valid ones', () => {
    withScripts(['{not valid json', JSON.stringify({ '@type': 'Organization' })]);
    expect(extractJsonLdTypes()).toEqual(['Organization']);
  });

  it('dedupes repeated types', () => {
    withScripts([
      JSON.stringify({ '@type': 'Organization' }),
      JSON.stringify({ '@graph': [{ '@type': 'Organization' }] }),
    ]);
    expect(extractJsonLdTypes()).toEqual(['Organization']);
  });

  it('reads a top-level JSON-LD array block (no wrapping @graph)', () => {
    withScripts([
      JSON.stringify([{ '@type': 'Organization' }, { '@type': 'WebSite' }]),
    ]);
    expect(extractJsonLdTypes().sort()).toEqual(['Organization', 'WebSite'].sort());
  });

  it('unions a container @type with its @graph items', () => {
    withScripts([
      JSON.stringify({ '@type': 'WebPage', '@graph': [{ '@type': 'Article' }] }),
    ]);
    expect(extractJsonLdTypes().sort()).toEqual(['Article', 'WebPage'].sort());
  });
});
