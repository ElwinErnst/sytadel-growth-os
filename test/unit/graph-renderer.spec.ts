import {
  renderConstellationHtml,
  renderGraphJson,
  safeJsonForScript,
} from '../../src/modules/graph/graph-renderer';
import { DomainGraph } from '../../src/modules/graph/graph.types';

function baseGraph(overrides: Partial<DomainGraph> = {}): DomainGraph {
  return {
    workspace: { id: 'ws-1', slug: 'acme', name: 'Acme' },
    nodes: [{ id: 'workspace:ws-1', type: 'workspace', label: 'Acme' }],
    edges: [],
    generatedAt: '2026-01-01T00:00:00.000Z',
    stats: { nodes: 1, edges: 0 },
    ...overrides,
  };
}

describe('renderGraphJson', () => {
  it('round-trips via JSON.parse to an equal graph', () => {
    const graph = baseGraph({
      nodes: [
        { id: 'workspace:ws-1', type: 'workspace', label: 'Acme' },
        {
          id: 'evidence:e1',
          type: 'evidence',
          label: 'Pricing page',
          sublabel: 'https://example.com',
          meta: { bytes: 42 },
        },
      ],
      edges: [{ from: 'evidence:e1', to: 'signal:s1', kind: 'evidence-signal' }],
    });
    const json = renderGraphJson(graph);
    expect(JSON.parse(json)).toEqual(graph);
  });
});

describe('renderConstellationHtml', () => {
  it('returns a full HTML document with the embedded graph-data script', () => {
    const html = renderConstellationHtml(baseGraph());
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('<script id="graph-data" type="application/json">');
    expect(html).toContain('</html>');
  });

  it('renders without throwing for an empty graph (workspace node only)', () => {
    const graph = baseGraph();
    expect(() => renderConstellationHtml(graph)).not.toThrow();
    const html = renderConstellationHtml(graph);
    expect(html).toContain('No data yet');
  });

  it('neutralizes a malicious label so it cannot break out of the inline script or inject HTML', () => {
    const payload = '</script><img src=x onerror=alert(1)>';
    const graph = baseGraph({
      nodes: [
        { id: 'workspace:ws-1', type: 'workspace', label: 'Acme' },
        { id: 'evidence:e1', type: 'evidence', label: payload },
      ],
    });
    const html = renderConstellationHtml(graph);

    // Exactly the two legitimate <script>...</script> blocks this renderer
    // emits (graph-data + runtime) — the payload's own "</script>" must not
    // add a third, unescaped occurrence.
    const scriptCloseCount = html.split('</script>').length - 1;
    expect(scriptCloseCount).toBe(2);

    // The raw tag must never appear as an actual HTML element.
    expect(html).not.toMatch(/<img[\s>]/i);
    expect(html).not.toContain('<script>alert');

    // The payload is still present, but only inside the escaped JSON payload
    // (as < / > sequences, not real angle brackets).
    expect(html).toContain('onerror=alert(1)');
    expect(html).toContain('\\u003cimg');
    expect(html).toContain('\\u003c/script\\u003e');
  });

  it('round-trips the escaped payload back to the original string via JSON.parse', () => {
    const payload = '</script><img src=x onerror=alert(1)>';
    const encoded = safeJsonForScript({ label: payload });
    expect(JSON.parse(encoded)).toEqual({ label: payload });
  });
});
