/**
 * DTOs for the domain-graph export. These are pure data shapes — no behavior —
 * assembled by `GraphService` and consumed by the pure renderer
 * (`graph-renderer.ts`). Every field here may ultimately originate from
 * operator-supplied or fetched content, so it MUST be treated as untrusted
 * when rendered (see `graph-renderer.ts`).
 */

export type GraphNodeType =
  | 'workspace'
  | 'evidence'
  | 'signal'
  | 'brief'
  | 'icp'
  | 'account'
  | 'run';

/**
 * A node in the domain graph. `id` is namespaced per type (e.g.
 * `evidence:<uuid>`, `icp:<version>`) so ids never collide across types.
 */
export interface GraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  sublabel?: string;
  meta?: Record<string, string | number>;
}

export type GraphEdgeKind =
  | 'evidence-signal'
  | 'signal-brief'
  | 'signal-icp'
  | 'icp-account'
  | 'run-signal'
  | 'run-brief';

/** A directed edge between two namespaced node ids. */
export interface GraphEdge {
  from: string;
  to: string;
  kind: GraphEdgeKind;
}

export interface DomainGraph {
  workspace: { id: string; slug: string; name: string };
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** ISO timestamp of when the graph was assembled. Passed in, never computed here. */
  generatedAt: string;
  /** Deterministic counts, e.g. nodes.evidence, nodes.signal, edges.total. */
  stats: Record<string, number>;
}
