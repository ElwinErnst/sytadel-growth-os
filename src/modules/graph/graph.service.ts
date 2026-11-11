import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Workspace } from '../workspaces/entities/workspace.entity';
import { AgentRun } from '../runs/entities/agent-run.entity';
import { SourceEvidence } from '../evidence/entities/source-evidence.entity';
import { MarketSignal } from '../signals/entities/market-signal.entity';
import { FounderBrief } from '../briefs/entities/founder-brief.entity';
import { IcpProfile } from '../icp/entities/icp-profile.entity';
import { Account } from '../accounts/entities/account.entity';
import { AccountAssessment } from '../accounts/entities/account-assessment.entity';
import { DomainGraph, GraphEdge, GraphNode } from './graph.types';

/**
 * Caps on how much of each table a single export pulls in, so a very large
 * workspace still produces a bounded, readable graph instead of an unbounded
 * query. Generous enough to cover any realistic workspace in this slice.
 */
const ROW_CAP = 5000;

/** Keep node labels/sublabels readable in the rendered constellation. */
const LABEL_MAX = 140;

function truncate(value: string, max = LABEL_MAX): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

/**
 * Assembles the read-only domain graph (workspace → evidence → signals →
 * briefs/ICPs → accounts) for export. Pure assembly: no writes, no side
 * effects. Queries repositories directly (rather than through the feature
 * services) because this needs unpaginated, unfiltered, deterministically
 * ordered reads across several tables, including whole ICP version history
 * that no existing service method exposes.
 *
 * Edges are only ever created from REAL persisted references; if a
 * referenced node is missing (should not happen given FK/ref-integrity
 * guarantees elsewhere, but defense in depth), the edge is skipped rather
 * than fabricating a node to satisfy it.
 */
@Injectable()
export class GraphService {
  constructor(
    @InjectRepository(Workspace)
    private readonly workspaces: Repository<Workspace>,
    @InjectRepository(AgentRun)
    private readonly runs: Repository<AgentRun>,
    @InjectRepository(SourceEvidence)
    private readonly evidence: Repository<SourceEvidence>,
    @InjectRepository(MarketSignal)
    private readonly signals: Repository<MarketSignal>,
    @InjectRepository(FounderBrief)
    private readonly briefs: Repository<FounderBrief>,
    @InjectRepository(IcpProfile)
    private readonly icpProfiles: Repository<IcpProfile>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    @InjectRepository(AccountAssessment)
    private readonly assessments: Repository<AccountAssessment>,
  ) {}

  async buildGraph(
    workspaceId: string,
    generatedAt: string,
  ): Promise<DomainGraph> {
    const workspace = await this.workspaces.findOne({
      where: { id: workspaceId },
    });
    if (!workspace) {
      throw new NotFoundException(`Workspace ${workspaceId} not found`);
    }

    const [
      runRows,
      evidenceRows,
      signalRows,
      briefRows,
      icpRows,
      accountRows,
      assessmentRows,
    ] = await Promise.all([
      this.runs.find({
        where: { workspaceId },
        order: { createdAt: 'ASC', id: 'ASC' },
        take: ROW_CAP,
      }),
      this.evidence.find({
        where: { workspaceId },
        order: { ingestedAt: 'ASC', id: 'ASC' },
        take: ROW_CAP,
      }),
      this.signals.find({
        where: { workspaceId },
        order: { createdAt: 'ASC', id: 'ASC' },
        take: ROW_CAP,
      }),
      this.briefs.find({
        where: { workspaceId },
        order: { createdAt: 'ASC', id: 'ASC' },
        take: ROW_CAP,
      }),
      this.icpProfiles.find({
        where: { workspaceId },
        order: { version: 'ASC' },
        take: ROW_CAP,
      }),
      this.accounts.find({
        where: { workspaceId },
        order: { createdAt: 'ASC', id: 'ASC' },
        take: ROW_CAP,
      }),
      this.assessments.find({
        where: { workspaceId },
        order: { createdAt: 'ASC', id: 'ASC' },
        take: ROW_CAP,
      }),
    ]);

    const nodes: GraphNode[] = [];
    const nodeIds = new Set<string>();
    const addNode = (node: GraphNode) => {
      nodes.push(node);
      nodeIds.add(node.id);
    };

    const workspaceNodeId = `workspace:${workspace.id}`;
    addNode({
      id: workspaceNodeId,
      type: 'workspace',
      label: truncate(workspace.name),
      sublabel: workspace.slug,
      meta: {
        evidence: evidenceRows.length,
        signals: signalRows.length,
        runs: runRows.length,
        briefs: briefRows.length,
        icpVersions: icpRows.length,
        accounts: accountRows.length,
      },
    });

    for (const run of runRows) {
      addNode({
        id: `run:${run.id}`,
        type: 'run',
        label: truncate(run.agentRole),
        sublabel: `${run.status} / ${run.stage}`,
        meta: {
          status: run.status,
          stage: run.stage,
          provider: run.provider,
          model: run.model,
          createdAt: run.createdAt.toISOString(),
        },
      });
    }

    for (const e of evidenceRows) {
      addNode({
        id: `evidence:${e.id}`,
        type: 'evidence',
        label: truncate(e.sourceName),
        sublabel: truncate(e.sourceUrl, 80),
        meta: {
          provenance: e.provenance,
          bytes: e.contentBytes,
          ingestedAt: e.ingestedAt.toISOString(),
        },
      });
    }

    for (const s of signalRows) {
      addNode({
        id: `signal:${s.id}`,
        type: 'signal',
        label: truncate(s.statement),
        sublabel: `${s.category} / ${s.kind}`,
        meta: {
          category: s.category,
          kind: s.kind,
          confidence: s.confidence,
        },
      });
    }

    for (const b of briefRows) {
      addNode({
        id: `brief:${b.runId}`,
        type: 'brief',
        label: truncate(b.title),
        sublabel: `run ${b.runId.slice(0, 8)}`,
        meta: { createdAt: b.createdAt.toISOString() },
      });
    }

    for (const icp of icpRows) {
      addNode({
        id: `icp:${icp.version}`,
        type: 'icp',
        label: truncate(icp.title),
        sublabel: `v${icp.version}`,
        meta: {
          version: icp.version,
          sourceSignalCount: icp.sourceSignalCount,
          segments: icp.content.segments.length,
        },
      });
    }

    for (const a of accountRows) {
      addNode({
        id: `account:${a.id}`,
        type: 'account',
        label: truncate(a.name),
        sublabel: a.domain ? truncate(a.domain, 80) : undefined,
        meta: a.domain ? { domain: a.domain } : {},
      });
    }

    const edges: GraphEdge[] = [];
    const addEdge = (edge: GraphEdge) => {
      // Reference integrity: never fabricate a node to satisfy an edge.
      if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) return;
      edges.push(edge);
    };

    // evidence -> signal (MarketSignal.evidenceId)
    for (const s of signalRows) {
      addEdge({
        from: `evidence:${s.evidenceId}`,
        to: `signal:${s.id}`,
        kind: 'evidence-signal',
      });
    }

    // run -> signal (MarketSignal.runId)
    for (const s of signalRows) {
      addEdge({
        from: `run:${s.runId}`,
        to: `signal:${s.id}`,
        kind: 'run-signal',
      });
    }

    // run -> brief (FounderBrief.runId)
    for (const b of briefRows) {
      addEdge({
        from: `run:${b.runId}`,
        to: `brief:${b.runId}`,
        kind: 'run-brief',
      });
    }

    // signal -> brief (FounderBrief.content.findings[].signalIds)
    for (const b of briefRows) {
      for (const finding of b.content.findings) {
        for (const signalId of finding.signalIds) {
          addEdge({
            from: `signal:${signalId}`,
            to: `brief:${b.runId}`,
            kind: 'signal-brief',
          });
        }
      }
    }

    // signal -> icp (IcpProfile.content.segments[].signalIds + keyPains[].signalIds)
    for (const icp of icpRows) {
      const signalIds = [
        ...icp.content.segments.flatMap((seg) => seg.signalIds),
        ...icp.content.keyPains.flatMap((p) => p.signalIds),
      ];
      for (const signalId of signalIds) {
        addEdge({
          from: `signal:${signalId}`,
          to: `icp:${icp.version}`,
          kind: 'signal-icp',
        });
      }
    }

    // icp -> account (AccountAssessment.icpVersion + accountId)
    for (const a of assessmentRows) {
      addEdge({
        from: `icp:${a.icpVersion}`,
        to: `account:${a.accountId}`,
        kind: 'icp-account',
      });
    }

    // Dedup identical edges (e.g. repeated assessments against the same ICP
    // version) and sort deterministically.
    const dedupedEdges = dedupeEdges(edges);
    dedupedEdges.sort(
      (x, y) =>
        x.kind.localeCompare(y.kind) ||
        x.from.localeCompare(y.from) ||
        x.to.localeCompare(y.to),
    );

    const stats: Record<string, number> = {
      nodes: nodes.length,
      edges: dedupedEdges.length,
      workspaceNodes: 1,
      runNodes: runRows.length,
      evidenceNodes: evidenceRows.length,
      signalNodes: signalRows.length,
      briefNodes: briefRows.length,
      icpNodes: icpRows.length,
      accountNodes: accountRows.length,
    };

    return {
      workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name },
      nodes,
      edges: dedupedEdges,
      generatedAt,
      stats,
    };
  }
}

function dedupeEdges(edges: GraphEdge[]): GraphEdge[] {
  const seen = new Set<string>();
  const result: GraphEdge[] = [];
  for (const edge of edges) {
    const key = `${edge.kind} ${edge.from} ${edge.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(edge);
  }
  return result;
}
