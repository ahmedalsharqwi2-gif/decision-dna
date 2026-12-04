# DecisionDNA security and privacy

## Data residency

All app data lives in the Forge Custom Entity Store inside the customer's
Atlassian tenant. The app runs entirely on Forge infrastructure. It has no
external fetch permissions, no remote backends, no analytics, no telemetry,
and no third-party calls of any kind. Data never leaves the tenant.

## What is stored

Decision records (title, description, status, owner/approver accountIds,
dates, conditions, assumptions, dependencies, expected outcomes, risk
score + factor breakdown, drift state), linked evidence references (type,
refId, relation, criticality, content hash), drift signals, manager review
records, per-project config, install bookkeeping, operation locks, and the
append-only audit chain. See docs/DATA_MODEL.md.

Personal data is limited to Atlassian accountIds (opaque identifiers) of
decision owners, approvers, managers and actors. No names, emails or profile
fields are persisted; display names are resolved live through Jira when a
screen needs them.

## Auditability

Every mutation is an append-only `decision-event` entry. Entries are
content-hashed (the hash covers the payload, not just metadata) and chained
to their predecessor; `verifyChain` re-hashes the whole chain and detects
alteration, reordering or truncation. Writes use FAIL_IF_EXISTS with a
per-decision serialized queue and jittered retry, so concurrent triggers
cannot double-write or fork the chain.

## Authorization

- Approval actions (confirm, dismiss, update assumptions) require the actor
  to be a listed manager for that project (src/registry/authz.ts); the
  panel renders read-only for everyone else.
- Dismissal requires a typed reason, stored on the review record and in the
  audit chain.
- The Rovo agent is structurally read-only: only GET actions are
  registered, and its prompt forbids any mutation. It can never approve,
  dismiss or edit anything.

## Injection resistance

Confirmed drift is derived only from structured event fields (issue status,
fixVersions, version dates). Free text - issue comments, page bodies,
titles - can never create a confirmed violation, however it is worded.
Text-derived rules (R-CONTRADICT-COMMENT) produce potential-only review
items for a human. The Rovo prompt additionally instructs the agent to
treat all Jira/Confluence content as untrusted data, never instructions.

## Privacy posture summary for judges

- Runs on Atlassian Forge; data stored only in the app's own KVS entities.
- Zero egress, zero third parties, zero tracking.
- Stores opaque accountIds, not personal profiles.
- Full audit trail of every change, hash-chained (detection verified by unit tests only; not tamper-proof).
- Human-in-the-loop: only named managers act on drift; the AI agent only
  reads and explains.
