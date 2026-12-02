# DecisionDNA - Devpost description (DRAFT v2 for Ahmed's review; not submitted)

Claim discipline: every feature line below carries a tag.
- [verified on install] = observed working on the real dev-site install
- [untested on install] = built and unit-tested, not yet confirmed on the real install
- [unit-tested] = pure logic proven by the local test suite
- [not built] = does not exist yet

Nothing here is submitted anywhere. Submission needs Ahmed's personal approval.
This draft reflects the dev install at head 88e798c (Dec 2, 2026) after the
builder's E1-E4 checklist results.

## Inspiration

Teams make decisions in Confluence pages and Jira comments, and then reality
quietly moves on: a requirement is reopened, a dependency gets blocked, a
release date slips, the source page is edited. Nobody re-reads the decision.
Weeks later the team ships something the original decision would never have
approved. DecisionDNA watches the decision itself, not just the work.

## What it does

DecisionDNA records decisions as first-class, versioned records inside
Jira/Confluence, links them to the evidence they rest on, and raises a drift
signal the moment structured facts contradict them:

- Nine drift rules from the brief: six confirmed-drift rules (evidence
  issue reopened, blocker dependency blocked, requirement removed from
  scope, release deadline changed, assumption invalidated, review overdue)
  plus three potential-only rules (contradicting comment, stale decision,
  source page edited - flagged for review because an edit alone does not
  prove a structured condition was contradicted). Confirmed signals come ONLY from structured event fields;
  free text, including hostile instruction-style comments, can never create
  a violation. [unit-tested] [verified on install: R-REOPEN fired from a real
  issue reopen on the dev site; replaying the transition raised no duplicate.
  untested on install: the Confluence page trigger and hourly sweep paths]
- Register a decision without leaving Jira: the issue panel has a
  "Register this issue as a decision" form (title, assumptions, optional
  review deadline), created through the audited registry with the current
  issue auto-linked as supporting evidence. [untested on install]
- A one-click demo seed loads a SYNTHETIC-labelled demo decision for the
  demo project from the panel, so evaluators can see the full story in
  minutes. [verified on install]
- A Jira issue panel shows, for the issue you are viewing, every linked
  decision, its drift state, its risk score, and its signals, plus a
  project-wide list of all decisions sorted violated first, with actions
  gated by who is looking. [verified on install: panel renders, violated
  and critical badges and the R-REOPEN signal row confirmed on the dev
  site. Untested on install: the project-wide list and the register form]
- Every signal goes through a manager-approval workflow: request approval,
  confirm, dismiss (reason mandatory), or update assumptions. Only listed
  per-project managers can act; projects without managers fall back to
  configured reviewers, defaulting to the installing user. The app creates
  a Jira review issue ONLY after a manager confirms, and never resolves or
  approves anything on its own. [verified on install: approval request
  routed to the fallback reviewer and Confirm created exactly one Jira
  issue (PAY-9) with labels decision-dna and drift-review. Partially
  verified: the dev site has a single user, so the fallback recipient
  identity is inferred, not observed. Untested on install: Dismiss and
  Update assumptions; the second-confirm rejection is covered by tests but
  the UI hides the buttons after decision, so it was not exercised]
- Every mutation is written to a SHA-256 hash-chained audit log before it
  happens; tampering, gaps, and reordering are detectable. [unit-tested]
- A transparent risk model (six weighted factors, capped at 100) scores
  every decision when signals are written. [verified on install: the demo
  decision shows risk 45, critical, violated on the dev site. The
  per-factor explanation breakdown is unit-tested but not persisted, so
  the install shows the score only]

## How we built it

- Atlassian Forge, Node.js runtime, TypeScript, Custom Entity Store
  (5 entities, 10 indexes) for all app data. No external servers, no
  credentials anywhere; 7 OAuth scopes, deliberately NOT including broad
  admin scopes. [verified on install: entities and indexes deployed]
- Deterministic, pure-function drift engine: no LLM in the detection path,
  so every signal is explainable and every rule is unit-testable. [unit-tested]
- Jira issue/version triggers, Confluence page triggers, and an hourly
  scheduled sweep; idempotent signal writes (fingerprint + fail-if-exists)
  so Atlassian's occasional duplicate invocations never double-raise.
  [verified on install: Jira issue events run clean; others pending]
- 113 unit tests run locally against an in-memory storage adapter, including
  a parity test that scans all code for storage entity/index names and fails
  unless each one is declared in the manifest. [unit-tested: 113/113 passing]
- The manifest has stayed byte-identical across every deploy: zero scope
  changes, zero re-consent. [verified on install]

## Challenges (all hit on the real install, all fixed)

- Fixture-vs-reality bugs are the tax on local-only testing. The Custom
  Entity Store 404s on any entity not declared in the manifest (our config
  read used an undeclared entity name), and Jira's event timestamp is a
  string of epoch milliseconds, not the ISO string our fixtures used, so
  `new Date(timestamp)` produced Invalid Date and crashed every trigger.
  Both are fixed and covered by regression tests, including defensive
  payload parsing everywhere and the entity/manifest parity scan.
  [verified on install: fixes confirmed on the dev site]
- Custom Entity Store schemas cannot be edited down after deploy (entities
  and attributes are undeletable), so the schema had to be right before the
  first deploy, including details like named indexes requiring a range
  attribute and string attributes never being empty.
- The site-admin fallback we wanted for manager-less projects would have
  required a broad admin scope; we redesigned it as an explicitly configured
  fallback list defaulting to the installing user instead of widening
  permissions.
- `ignoreSelf` filtering exists only for Jira triggers, so Confluence
  self-generated events are filtered in code via the payload's
  selfGenerated flag.

## What we learned

Forge's trigger + custom-entity model covers a surprising amount of app
backend without any infrastructure, but the constraints (index shapes,
undeletable schema, payload field types that differ from intuition) reward
verifying against the live platform early, not just the docs.

## What's next

- Confluence macro capture, so decisions can be registered from the pages
  where they are written. [not built]
- Rovo agent surface for natural-language decision queries. [not built]
- Notifications (issue comments / DMs) on confirmed drift. [not built]

## Built and verified status, one line

Local: 113/113 unit tests passing, forge lint clean, manifest unchanged
across all deploys. Install (dev site, head 88e798c): issue events clean,
panel renders, demo seed loads, a real issue reopen raises exactly one
signal (replay-safe), approval routes to fallback, Confirm creates one
labelled Jira review issue. Open verification items: Confluence trigger,
hourly sweep, Dismiss, Update assumptions, fallback recipient on a
multi-user site. The earlier risk-0 display issue is fixed and verified
(score 45 on the demo decision); only the score is stored, not the
per-factor breakdown.
