import { STEP_MARKER } from '../../src/modules/llm/providers/fixture.provider';
import {
  analysisJson,
  briefJson,
  createTestApp,
  TestApp,
  uniqueSlug,
} from './harness';

function icpJson(): string {
  return JSON.stringify({
    title: 'ICP: AI-agent startups',
    summary: 'Teams shipping autonomous agents that need agent identity.',
    segments: [
      {
        name: 'AI-agent startups',
        description: 'Startups deploying autonomous agents.',
        signalRefs: [1],
      },
    ],
    idealCharacteristics: ['multi-tenant B2B SaaS'],
    keyPains: [{ pain: 'API keys insufficient for agents', signalRefs: [1] }],
    disqualifiers: ['single-tenant internal tools'],
    recommendedBeachhead: 'AI-agent startups',
    hypothesesToValidate: ['They will pay for agent identity'],
    uncertainty: ['Limited signal volume'],
  });
}

function assessmentJson(fitScore: number, segmentRefs: number[]): string {
  return JSON.stringify({
    fitScore,
    matchedSegmentRefs: segmentRefs,
    rationale: 'Ships autonomous agents; multi-tenant.',
    gaps: [],
    recommendedNextStep: 'Research their agent stack.',
  });
}

function allSteps(icp: string, assessment: string) {
  return (req: { system: string }) => {
    if (req.system.includes(STEP_MARKER.analysis)) {
      return analysisJson('AI-agent startups want agent identity');
    }
    if (req.system.includes(STEP_MARKER.icp)) return icp;
    if (req.system.includes(STEP_MARKER.account)) return assessment;
    return briefJson();
  };
}

/** Seed a workspace with the full chain: evidence -> signal -> brief, plus an
 * ICP (grounded in that signal) and an account scored against it. */
async function seedFullChain(t: TestApp) {
  const workspace = await t.workspaces.getOrCreate(uniqueSlug());
  const evidence = await t.evidence.ingest({
    workspaceId: workspace.id,
    sourceName: 'src',
    sourceUrl: 'https://example.com',
    retrievedAt: new Date('2026-10-02T00:00:00Z'),
    content: 'agents need identity',
  });
  const run = await t.orchestrator.startRun({
    workspace,
    evidenceIds: [evidence.id],
    idempotencyKey: uniqueSlug('key'),
    executorId: 'local-cli',
  });
  const icp = await t.icp.generate(workspace.id, 'local-cli');
  const account = await t.accounts.add({
    workspaceId: workspace.id,
    name: 'Agentify',
    notes: 'multi-tenant SaaS shipping AI agents',
  });
  const [outcome] = await t.accounts.score(workspace.id, 'local-cli');

  return { workspace, evidence, run, icp, account, outcome };
}

describe('GraphService (integration)', () => {
  it('assembles a graph with real nodes for every domain type and no fabricated edges', async () => {
    const t = await createTestApp(allSteps(icpJson(), assessmentJson(0.8, [1])));
    try {
      const { workspace, evidence, run, icp, account } = await seedFullChain(t);

      const generatedAt = '2026-11-11T00:00:00.000Z';
      const graph = await t.graph.buildGraph(workspace.id, generatedAt);

      expect(graph.generatedAt).toBe(generatedAt);
      expect(graph.workspace).toEqual({
        id: workspace.id,
        slug: workspace.slug,
        name: workspace.name,
      });

      const nodeIds = new Set(graph.nodes.map((n) => n.id));
      expect(nodeIds.has(`workspace:${workspace.id}`)).toBe(true);
      expect(nodeIds.has(`run:${run.id}`)).toBe(true);
      expect(nodeIds.has(`evidence:${evidence.id}`)).toBe(true);
      expect(nodeIds.has(`icp:${icp.version}`)).toBe(true);
      expect(nodeIds.has(`account:${account.id}`)).toBe(true);

      const signalNodes = graph.nodes.filter((n) => n.type === 'signal');
      const briefNodes = graph.nodes.filter((n) => n.type === 'brief');
      expect(signalNodes.length).toBeGreaterThan(0);
      expect(briefNodes.length).toBeGreaterThan(0);
      expect(briefNodes[0]!.id).toBe(`brief:${run.id}`);

      // Real persisted links: evidence -> signal, signal -> icp, icp -> account.
      expect(
        graph.edges.some(
          (e) =>
            e.kind === 'evidence-signal' &&
            e.from === `evidence:${evidence.id}` &&
            signalNodes.some((n) => n.id === e.to),
        ),
      ).toBe(true);
      expect(
        graph.edges.some(
          (e) => e.kind === 'signal-icp' && e.to === `icp:${icp.version}`,
        ),
      ).toBe(true);
      expect(
        graph.edges.some(
          (e) =>
            e.kind === 'icp-account' &&
            e.from === `icp:${icp.version}` &&
            e.to === `account:${account.id}`,
        ),
      ).toBe(true);
      expect(
        graph.edges.some(
          (e) =>
            e.kind === 'signal-brief' && e.to === `brief:${run.id}`,
        ),
      ).toBe(true);

      // Reference integrity: every edge endpoint must be a real node.
      for (const edge of graph.edges) {
        expect(nodeIds.has(edge.from)).toBe(true);
        expect(nodeIds.has(edge.to)).toBe(true);
      }

      expect(graph.stats.nodes).toBe(graph.nodes.length);
      expect(graph.stats.edges).toBe(graph.edges.length);
    } finally {
      await t.close();
    }
  });

  it('builds a minimal graph (just the workspace core node) for an empty workspace', async () => {
    const t = await createTestApp(allSteps(icpJson(), assessmentJson(0.8, [1])));
    try {
      const ws = await t.workspaces.getOrCreate(uniqueSlug());
      const graph = await t.graph.buildGraph(ws.id, '2026-11-11T00:00:00.000Z');
      expect(graph.nodes).toEqual([
        {
          id: `workspace:${ws.id}`,
          type: 'workspace',
          label: ws.name,
          sublabel: ws.slug,
          meta: {
            evidence: 0,
            signals: 0,
            runs: 0,
            briefs: 0,
            icpVersions: 0,
            accounts: 0,
          },
        },
      ]);
      expect(graph.edges).toEqual([]);
    } finally {
      await t.close();
    }
  });
});
