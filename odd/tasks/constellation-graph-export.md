# Feature: Constellation graph export

## Objective
Give Growth OS a visual, map-like view of its own domain graph — a self-contained
"constellation" HTML (and raw JSON) exported from the CLI, with the real data baked
in. No HTTP server, no new runtime surface: respects CLI-first + the isolated-runtime
boundary.

## Problem / Why
The domain (workspaces → evidence → signals → briefs → ICPs → accounts) is only
inspectable today as text/markdown. A visual graph makes the grounding legible at a
glance: which evidence sustains which signal, which signals sustain a brief/ICP, which
accounts were scored against which ICP. Inspired by a departments-around-a-core map UI.

## Scope (authorized)
- New module `src/modules/graph/` (service + pure renderer + Nest module + DTOs).
- New CLI command `export-graph`.
- Unit + integration tests.
- No schema/migration changes. No new entities. Read-only over existing data.

## Constraints
- CLI-first, **no HTTP server** (hard boundary). Output is a file.
- Self-contained HTML: **no external libs, no fetch** (CSP-safe, data embedded).
- **All source content is untrusted**: statements/evidence/names MUST be safely
  encoded when embedded (no `</script>` breakout, HTML-escaped text). Hard requirement.
- Reference integrity edges come from REAL persisted links only:
  - evidence→signal: `MarketSignal.evidenceId` (FK).
  - signal→brief: `FounderBrief.content.findings[].signalIds` (jsonb).
  - signal→ICP: `IcpProfile.content.segments[].signalIds` + `keyPains[].signalIds`.
  - ICP→assessment: `AccountAssessment.matchedSegments` (segment names) + `icpVersion`.
  - assessment→account: `AccountAssessment.accountId` (FK).
- English only (code, comments, UI copy). Conventional commits, no AI attribution.

## Route
Delegated direct — single writer (2+ non-trivial files). No SDD.

## Tasks
- [x] T1 — Graph DTOs + `GraphService.buildGraph(workspaceId, generatedAt)`. Injects
      repos directly (no finder exposes full ICP-version history / all assessments);
      ROW_CAP=5000 bounded read. Deterministic ordering, edges only from real refs.
- [x] T2 — Pure `renderConstellationHtml` + `renderGraphJson` + `safeJsonForScript`;
      self-contained canvas constellation (core + hub rings, starfield, pan/zoom,
      tooltips via textContent). No external libs, no fetch.
- [x] T3 — `GraphModule` wired; registered in `AppModule`; injected into `GrowthCli`.
- [x] T4 — CLI `export-graph --workspace <slug> [--out <path>] [--format html|json]`
      + USAGE line (stdout if no --out).
- [x] T5 — Tests: unit `graph-renderer.spec.ts` (5 tests incl. `</script>` injection
      neutralization) PASS; integration `graph.spec.ts` written, NOT executed (DB).
- [~] T6 — Verify: typecheck clean, unit 77/77, lint clean. Demo rendered with real
      renderer + opened in browser (canvas draws). Integration spec unexecuted:
      port 5440 held by an unrelated project's container; not stopped (boundary).

## Acceptance
- `npm run typecheck` clean; `npm test` green (unit at minimum; integration if DB up).
- Renderer output contains no unescaped untrusted content (test proves `</script>`
  and `<img onerror>` payloads are neutralized).
- Edges reflect only real persisted refs; no fabricated links.

## Checks
- `npm run typecheck`
- `npm test` (unit always; integration needs migrated Postgres on :5440)
- `npm run lint`

## Delivery
single-pr (self-contained new module). Forecast ~600 authored lines — above the 400
heuristic but one coherent feature; not split artificially.

## Progress
- Data model mapped. Branch `feat/constellation-graph-export`.
- T1–T5 implemented (delegated writer), parent-verified: typecheck clean, unit 77/77
  (incl. injection test), lint clean. Demo rendered with real renderer + opened.
- Committed as `9fbb04e` (feat(graph): add constellation graph export).
- Open: integration `graph.spec.ts` unexecuted (port 5440 held by unrelated container).
  Push / PR remain the user's call.
