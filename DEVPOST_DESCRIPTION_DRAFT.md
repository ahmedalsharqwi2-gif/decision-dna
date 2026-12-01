# DecisionDNA — Devpost description (DRAFT for Ahmed's review; not submitted)

Everything below states only what is built. Items verified on a real
Atlassian site are marked [verified on install]; items that pass local tests
but have not yet run against a real install are marked [untested on
install]. Nothing here is submitted anywhere; submission needs Ahmed's
personal approval.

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

- Seven confirmed-drift rules from the brief (evidence issue reopened,
  blocker dependency blocked, requirement removed from scope, release
  deadline changed, assumption invalidated, review overdue, source page
  edited) plus two potential-only rules (contradicting comment, stale
  decision). Confirmed signals come ONLY from structured event fields;
  free text, including hostile instruction-style comments, can never create
  a violation. [untested on install: signal generation from real events]
- Every signal goes through a manager-approval workflow: request approval,
  confirm, dismiss (reason mandatory), or update assumptions. Only listed
  per-project managers can act; projects without managers fall back to
  configured reviewers, defaulting to the installing user. A Jira review
  issue is created by the app ONLY after a manager confirms.
  [untested on install: approval transitions and issue creation]
- A Jira issue panel shows, for the issue you are viewing, every linked
  decision, its drift state, its risk score, and its signals, with actions
  gated by who is looking at it. [verified on install: panel renders; the
  unlinked-issue empty state. Untested on install: populated sections]
- Every mutation is written to a SHA-256 hash-chained audit log before it
  happens; tampering, gaps, and reordering are detectable. [unit-tested]
- A transparent risk model (six weighted factors, each with a plain-language
  explanation, capped at 100) scores every decision. [unit-tested]

## How we built it

- Atlassian Forge, Node.js runtime, TypeScript, Custom Entity Store
  (5 entities, 10 custom indexes) for all app data. No external servers, no
  credentials anywhere; 7 OAuth scopes, deliberately NOT including broad
  admin scopes.
- Deterministic, pure-function drift engine: no LLM in the detection path,
  so every signal is explainable and every rule is unit-testable.
- Jira issue/version triggers, Confluence page triggers, and an hourly
  scheduled sweep; idempotent signal writes (fingerprint + fail-if-exists)
  so Atlassian's occasional duplicate invocations never double-raise.
- 90 unit tests run locally against an in-memory storage adapter; the Forge
  KVS adapter, trigger handlers, and UI glue are integration-verified
  separately.

## Challenges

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
undeletable schema, lint's src-relative handler resolution) reward reading
the validator as carefully as the docs.

## What's next

- Decision-creation UI (Confluence macro) so decisions can be registered
  from the pages where they are written. [not built]
- Seeded end-to-end verification on the dev site (a dev-only seed function
  is ready to ship). [not built]
- Rovo agent surface for natural-language decision queries. [not built]
- Notifications (issue comments / DMs) on confirmed drift. [not built]

## Built and verified status, one line

Local: 90/90 unit tests passing, forge lint clean.
Install: deployed v2.0.0 to a free dev site; installed on Jira and
Confluence; panel renders; storage indexes deploy. Seeded end-to-end flows
are pending a seed path or the Tier 3 creation UI.
