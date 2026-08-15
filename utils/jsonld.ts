// Extracts @type strings from the page's <script type="application/ld+json"> blocks.
//
// Passed directly to browser.scripting.executeScript({ func: extractJsonLdTypes }) — Chrome
// serializes the function via .toString() and runs it inside the target page with no closure
// over this module's scope. It must stay fully self-contained (no outer-scope refs, no helper
// functions declared outside this one) or serialization silently drops them at runtime even
// though unit tests below stay green.
export function extractJsonLdTypes(): string[] {
  function collectTypes(item: unknown, into: Set<string>) {
    if (!item || typeof item !== 'object') return;
    const value = (item as Record<string, unknown>)['@type'];
    const types = Array.isArray(value) ? value : value ? [value] : [];
    for (const t of types) {
      if (typeof t === 'string') into.add(t);
    }
  }

  const types = new Set<string>();

  document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
    let data: unknown;
    try {
      data = JSON.parse(script.textContent ?? '');
    } catch {
      return; // silently skip malformed JSON-LD blocks
    }

    if (Array.isArray(data)) {
      data.forEach((item) => collectTypes(item, types));
      return;
    }

    collectTypes(data, types); // the block's own @type, if any
    const graph = (data as Record<string, unknown> | null)?.['@graph'];
    if (Array.isArray(graph)) {
      graph.forEach((item) => collectTypes(item, types));
    }
  });

  return [...types];
}
