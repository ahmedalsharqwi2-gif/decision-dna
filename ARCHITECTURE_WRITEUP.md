# DecisionDNA — architecture write-up (as built, v2.0.0, head 4d66b6f)

> Historical snapshot. The current architecture doc is docs/ARCHITECTURE.md (final head); this file is kept for the v2.0.0-era record.

This describes the code as it exists in the repo. It replaces the proposal
documents for implementation purposes; where they disagree, this file wins.

## Shape

Plain Forge app, no remote, no Forge Remote, no external services:

- src/domain: record types, storage key builders (with the platform key
  regex enforced), default config.
- src/storage: an EntityStore abstraction with an in-memory implementation
  for tests and a KVS implementation (src/forge/storage-adapter.ts) for
  production. All business logic targets the abstraction, which is why 90
  unit tests run with no Atlassian site.
- src/drift: normalized event union, nine pure rule functions (7 confirmed
  from the brief + 2 potential-only), and the engine that runs them and
  separates confirmed violations from potential-review items. Rules are
  pure: no I/O, no clock reads, no free-text interpretation for confirmed
  findings.
- src/registry: decision/evidence/assumption mutations, each preceded by an
  audit entry; dependency graph with cycle detection; idempotent signal
  writer (finding fingerprint + fail-if-exists).
- src/audit: SHA-256 hash chain over audit entries; verify detects edits,
  gaps, and reordering.
- src/risk: six-factor weighted model (weights 0.30/0.20/0.15/0.15/0.10/
  0.10), per-factor explanations, score capped at 100.
- src/approval: authorization (per-project managers; configured fallback
  reviewers; installing user as the default fallback) and the workflow
  (request -> confirm | dismiss | update-assumptions -> close). Jira review
  issues are created asApp only inside confirm.
- src/panels: issue-panel data resolver and a pure view-model builder.
- src/forge: payload normalizers, retry/backoff for 429/5xx, trigger and
  sweep handlers, panel resolver glue, config loader, installer capture.
- src/frontend/panel.jsx: UI Kit panel (plain JSX; no business logic).

## Capture, read view and demo seed (added in Tier 3)

- Capture path: the Jira issue panel exposes "Register this issue as a decision"
  (title, assumptions, optional review deadline). Input is validated by the pure
  `parseRegisterInput`; creation goes through `RegistryService` so it is audited,
  and the current issue is auto-linked as `supports`/`high` evidence.
- Read view: `listProjectDecisions` returns every decision in the project with
  drift state, risk score and open/total signal counts, sorted violated >
  flagged > clear. Rendered in the panel under "All decisions in this project".
- Demo seed: the `seedDemo` resolver loads one SYNTHETIC-labelled demo decision
  for project PAY with evidence links to PAY-1..3 and source page DEC/65686.
  It is idempotent (title lookup) and creates no drift signals; those come only
  from real events.

## Data (Custom Entity Store, 5 entities)

decision (17 attributes, 4 indexes), evidence (10 attributes, 2 indexes),
drift-signal (8 attributes, 2 indexes), review (11 attributes, 1 index),
decision-event (audit entries, 8 attributes, 1 index). Indexes include the
range attribute the manifest schema requires. String attributes are never
written empty (optionals are omitted); storage keys match the platform
regex. Config lives in top-level KVS (drift config, installer record).

## Event flow

Jira issue events, Jira version events, Confluence page events, and an
hourly scheduled sweep normalize into DriftEvents, route to affected
decisions (evidence refId index, decision sourcePageId index, or the
watched-project scan), evaluate the rule set, and write findings
idempotently. Self-generated events are ignored: ignoreSelf on the Jira
triggers, a selfGenerated payload check for Confluence.

## Security posture

7 OAuth scopes (read:jira-work, write:jira-work, read:jira-user,
read:confluence-content.summary, read:confluence-content.all,
search:confluence, storage:app). No admin scopes; the site-admin fallback
was redesigned as configured-fallback + installer default precisely to
avoid manage:jira-configuration. Confirmed violations cannot originate
from free text. The app never approves, resolves, or creates issues on its
own: a human manager action is always required first, and it is recorded
in the audit chain with the actor's accountId.

## Verification status

- Unit-tested locally (90 tests): everything under domain, storage, audit,
  drift, risk, registry, approval (logic), panels (model + data resolver),
  install fallback precedence, retry.
- Verified on the dev install: deployment, installation on Jira +
  Confluence, entity indexes deployed, panel renders the empty state.
  (See REAL_INSTALL_CHECKLIST.md sections A-D.)
- Not yet run on a real install (needs seed data or the Tier 3 creation
  UI): signal generation from live events, approval transitions, asApp
  review-issue creation, populated panel sections, installer-fallback
  routing end to end. (REAL_INSTALL_CHECKLIST.md section E.)
