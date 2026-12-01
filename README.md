# DecisionDNA — Tier 1 (data model + drift engine)

Decision-drift detection for Jira and Confluence, built on Atlassian Forge for
Codegeist 2026. Tier 1 delivers the deterministic core: the storage schema, the
drift rule engine, the audit hash chain, the risk model, and the dependency
graph, all unit-tested locally with no Forge dev site required.

## What is in this chunk

| Area | Path | Status |
| --- | --- | --- |
| Domain types, storage keys, config | `src/domain/` | unit-tested |
| Entity-store abstraction + in-memory implementation | `src/storage/` | unit-tested |
| SHA-256 audit hash chain (append, verify, tamper/gap/reorder detection) | `src/audit/` | unit-tested |
| Drift rules (the brief's 7 confirmed rules + 2 extra potential-only rules) | `src/drift/rules.ts` | unit-tested |
| Drift engine (confirmed vs potential classes, idempotency fingerprints) | `src/drift/engine.ts` | unit-tested |
| Risk model (6 weighted factors, explained contributions, capped at 100) | `src/risk/` | unit-tested |
| Dependency graph (cycle detection, downstream traversal) | `src/registry/dependencies.ts` | unit-tested |
| Registry service (create/link/update, audit-before-mutation) | `src/registry/service.ts` | unit-tested |
| Signal writer (idempotent persistence via fingerprint + FAIL_IF_EXISTS) | `src/registry/signal-writer.ts` | unit-tested |
| Rate-limit backoff (429/5xx with jitter) | `src/forge/retry.ts` | unit-tested |
| Forge payload normalizers (Jira issue/version, Confluence page events) | `src/forge/payloads.ts` | integration-pending |
| KVS entity-store adapter | `src/forge/storage-adapter.ts` | integration-pending |
| Trigger/scheduled handlers | `src/forge/handlers.ts` | integration-pending |
| Forge manifest (5 storage entities, triggers, 7 scopes) | `manifest.yml` | integration-pending |

"Unit-tested" means covered by the 58 tests in `test/` (see
`test-output.txt` for the exact run). "Integration-pending" means the code
compiles and is reviewed against the current Forge docs, but needs a dev site
(`forge deploy` / `forge install`) to be exercised for real. Nothing in this
chunk has been deployed.

## Hard guarantees the tests enforce

- Confirmed violations come only from structured event fields. Free text,
  including hostile instruction-style comment text, can only ever produce a
  potential-review item, never a violation (see the injection test in
  `test/rules.test.ts`).
- The app never silently approves or resolves anything; manager approval is a
  separate, later workflow step (Tier 2).
- Signal writes are idempotent: replaying the same Forge event cannot create
  duplicate drift signals.
- Every mutation is preceded by an audit entry in a SHA-256 hash chain, and
  tampering, gaps, and reordering are detectable.
- Storage keys and attributes respect the Custom Entity Store constraints
  (key regex, no empty strings), so the schema is deploy-safe.

## Build and test

```sh
npm ci
npm run build   # tsc, strict mode
npm test        # build + node --test, 58 tests
```

Node 22+ required (developed on v22.23.5). No secrets anywhere; all runtime
credentials are Forge-managed.

## Schema deltas vs proposal v2 (additive, pre-first-deploy)

Three additive changes were made while implementing, before the schema freezes
at first deploy (Custom Entity Store entities/indexes cannot be deleted after
deploy):

1. `evidence.projectKey` attribute added so Jira/Confluence events can be
   routed to the decisions of the right project without scanning every
   project.
2. `decision` entity gained a simple index on `sourcePageId` (4 indexes total,
   within the 7-index platform limit) for the page-edit rule.
3. `DriftConfig.watchedProjects` added so the app only reacts to projects the
   team opted in.
