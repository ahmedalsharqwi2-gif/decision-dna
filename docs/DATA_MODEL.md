# DecisionDNA data model

All app state lives in the Forge Custom Entity Store (KVS). There is no
external database and no data leaves the Atlassian tenant.

IMPORTANT (verified against the official Forge storage reference,
developer.atlassian.com/platform/forge/storage-reference/entities/):
hosted storage is namespaced PER INSTALLATION, and "data stored by your
Forge app for one Atlassian app is not accessible from other Atlassian
apps" - the Jira and Confluence installations of this app have SEPARATE
stores. The registry is Jira-primary; Confluence-side reads go through the
bridge described in docs/CROSS_PRODUCT_STORAGE.md.

## Entities (manifest.yml `app.storage.entities`)

| Entity | Key shape | Purpose |
| --- | --- | --- |
| `decision` | `decision#<projectKey>#<decisionId>` | Decision record: title, status, conditions, assumptions, dependencies, expected outcomes, riskScore, riskBand factors, driftState |
| `evidence` | `evidence#<projectKey>#<decisionId>#<evidenceId>` | Linked evidence items with type, refId, relation, criticality |
| `drift-signal` | `dsignal#<projectKey>#<decisionId>#<signalId>` | Detected drift signals: ruleId, kind (confirmed/potential), severity, state, summary, detectedAt |
| `decision-event` | `devent#<decisionId>#<at>#<seq>` | Append-only audit chain entries; payload carries field-level changes and version snapshots |
| `review` | `review#<projectKey>#<decisionId>#<signalId>` | Manager review state per signal (awaiting-manager / confirmed / dismissed / assumptions-updated) |
| `config` | `config#<projectKey>` | Per-project drift config (watched projects, approval route, managers) |
| `install` | `install#<cloudId>` | Install bookkeeping, seeded once per site |
| `op-lock` | `oplock#<decisionId>#<signalId>` | Confirm-operation lock: owns the Jira issue created for a confirmed signal; orphaned issueKeys are adopted, stale locks (10 min) reclaimed, released on Jira failure |

Additive-only rule: once deployed, entities and attributes are only ever
added, never renamed or removed (Custom Entity Store constraint).

## Indexes

- `by-project-status` on `decision` (partition: projectKey) - sweeps and
  project pages read all decisions for a project through it.
- Attribute indexes used by `queryByAttribute` (e.g. `sourcePageId` on
  `decision`) for Confluence page-event lookups.

All queries paginate with cursors via `paginateAll` in
src/forge/storage-adapter.ts (pinned by test/pagination.test.ts).

## Audit chain

`decision-event` entries are append-only and content-hashed: each entry
chains to its predecessor and the hash covers the payload, so history
cannot be altered or reordered without detection (src/audit/chain.ts).
Writes use FAIL_IF_EXISTS with a per-decision in-process queue and jittered
retry (src/audit/writer.ts), so concurrent event handlers can never
double-write an entry. `verifyChain` re-hashes payloads, not just metadata.

Version history rides in the audit payload: `updateDecision` stores a
snapshot of changed fields per version, so any past state of a decision is
recoverable from the chain alone.

## Storage invariants

- Strings are never stored empty (KVS constraint); optional text is omitted.
- Every record carries its projectKey for tenant-level partitioning.
- Nothing is cached outside KVS; resolvers read through on every invocation.
