# DecisionDNA architecture

A Forge app for Jira and Confluence that records decisions, watches the
structured facts they depend on, and flags drift the moment reality
contradicts them. Everything runs inside the Atlassian tenant: compute is
Forge functions, storage is the Custom Entity Store, UI is Forge UI Kit
(issue panel) plus a Custom UI SPA (project/global pages) and a native
Confluence macro.

## Module map

```
src/domain      types, config, key builders (pure)
src/registry    decision service, authz, graph, impact, timeline, signal writer
src/drift       rule engine + 9 rules + drift event types (pure)
src/risk        weighted 0-100 risk model with per-factor breakdown (pure)
src/audit       append-only hash-chained event log + serialized writer
src/capture     decision registration / update / supersede
src/approval    manager routing + fallback
src/forge       handlers (triggers), resolvers, storage adapter, retry, payloads
src/rovo        7 read-only analyst actions with citations (pure)
src/frontend    issue panel (UI Kit), pages SPA (Custom UI), macro
```

The domain, drift, risk, registry and rovo layers are pure TypeScript with
no Forge imports, which is why 197 unit tests run locally with `node --test`
and no Atlassian credentials. The forge layer is a thin adapter.

## Runtime flows

**Event path (Jira issue / Confluence page / hourly sweep).**
Trigger -> src/forge/handlers.ts -> build DriftEvent -> per decision:
drift engine evaluates the 9 rules against the stored record + event ->
SignalWriter persists new signals (dedupe via FAIL_IF_EXISTS) -> risk model
recomputes score + band -> `risk-recalculated` and signal events appended to
the audit chain (per-decision serialized, jittered conflict retry).

**Confirmed-drift approval path.**
Confirmed signal -> review record (awaiting-manager) routed to the project's
manager or the configured fallback -> manager confirms/dismisses in the
issue panel (dismissal requires a typed reason) -> confirm takes an op-lock,
creates/links the Jira issue (orphan issueKeys adopted, stale locks
reclaimed after 10 min, lock released on Jira failure) -> audit entry.

**Read paths.**
- Issue panel (UI Kit): panel model built server-side from decision +
  signals + review states; shows risk band and per-factor breakdown.
- Project/global pages (Custom UI SPA): overview, registry, evidence graph
  (SVG, keyboard accessible with list fallback), impact analysis, timeline,
  review queue; all data via pages-resolver functions.
- Confluence macro (native render): decision summary for the page.
- Rovo agent `decision-dna-analyst`: 7 read-only GET actions, every answer
  carries citations (decision ids, issue keys, page ids, Jira base URL). No
  write actions are registered, so the agent is structurally read-only.

## Security and integrity

- Append-only audit chain: entries are content-hashed (payload included)
  and chained; `verifyChain` detects edited entries, gaps and reordering.
  A head anchor (entry count + head hash) is written to a separate record
  after every append, so deleting the newest entries is detected (unit
  test). Chains written before the anchor existed verify as "unanchored"
  until their next append. Not tamper-proof: someone who can delete both
  the entries and the anchor record is not detected.
- Registry authz (src/registry/authz.ts): only listed per-project managers
  run approval actions; everyone else is read-only.
- Confirmed signals come only from structured event fields; free text
  (including instruction-style comment text) can never create a violation.
- No egress: the manifest requests no external fetch permissions.

## Testing

197 unit tests (node:test, no network) cover rules, risk, audit
integrity/concurrency, registry updates/authz, graph/impact/timeline,
rovo actions, pagination, payload parsing, and panel shaping. Live-install
verification (forge deploy, E2E triggers, Rovo activation) runs on the dev
site; status is tracked in docs/JUDGING_EVIDENCE.md.
