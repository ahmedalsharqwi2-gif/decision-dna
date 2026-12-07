# DecisionDNA - Devpost description (historical draft; the Devpost entry was submitted on 2026-12-06 and the live entry plus docs/JUDGING_EVIDENCE.md are the current record)

Claim discipline: every feature line carries a tag.
- [verified on install] = observed working on the real dev-site install
- [pending live] = (historical tag) built and unit-tested; live verification
  was still open when this draft was written, see the live entry (see docs/JUDGING_EVIDENCE.md)
- [unit-tested] = proven by the local test suite (198 tests)

Nothing here is submitted anywhere. Submission requires the project
owner's approval. Supersedes an earlier draft.

## Inspiration

Teams make decisions in Confluence pages and Jira comments, and then reality
quietly moves on: a requirement is reopened, a dependency gets blocked, a
release date slips, the source page is edited. Nobody re-reads the decision.
Weeks later the team ships something the original decision would never have
approved. DecisionDNA watches the decision itself, not just the work.

## What it does

DecisionDNA records decisions as first-class, versioned records inside Jira
and Confluence, links them to the evidence they rest on, and raises a drift
signal the moment structured facts contradict them.

- **Nine deterministic drift rules.** Six confirmed-drift rules (evidence
  issue reopened, blocker dependency blocked, requirement removed from
  scope, release deadline changed, assumption invalidated, review overdue)
  plus three potential-only rules (contradicting comment, stale decision,
  source page edited - an edit alone does not prove a condition was
  contradicted, so it goes to human review). Confirmed signals come ONLY
  from structured event fields; free text, including hostile
  instruction-style comments, can never create a violation. [unit-tested]
  [verified on install: R-REOPEN fired from a real reopen, replay-safe]
- **Explainable risk.** Every decision carries a 0-100 weighted risk score
  across six factors (violations, evidence criticality, dependency
  importance, change severity, decision age, review deadline) with a
  persisted per-factor breakdown and band (low/moderate/high/critical),
  shown in the panel and pages and returned by the Rovo agent. The UI
  states plainly that a signal's severity and the decision's risk band are
  different measures. [unit-tested] [pending live]
- **Evidence graph, impact analysis, timeline.** The project and global
  pages render an interactive evidence graph (keyboard accessible, with a
  list fallback), trace which downstream decisions a drifted decision
  impacts through dependency paths, and rebuild the decision's full
  timeline from the audit chain. [unit-tested] [pending live]
- **Manager approval workflow.** Request approval, confirm, dismiss (reason
  mandatory), or update assumptions. Only listed per-project managers can
  act; everyone else gets a read-only view. Projects without managers fall
  back to configured reviewers, defaulting to the installer captured from
  the trusted app lifecycle event - never to whoever opens the app first.
  The app creates exactly one Jira review issue, only after a manager
  confirms; concurrent confirms cannot duplicate it, and an orphaned issue
  from an interrupted attempt is adopted, not duplicated. [unit-tested]
  [verified on install: routing + single issue creation, confirmed again
  2026-12-02]
- **Hash-chained audit trail.** Every mutation is an append-only,
  SHA-256 hash-chained event (payload included in the hash), written before
  the mutation completes; alteration, gaps and reordering are detectable by
  the chain check (verified by unit tests; the app has no screen that runs
  the check; not tamper-proof; a separate head anchor makes deletion of the newest entries detectable, but someone who can delete both the entries and the anchor record is not detected). Version history rides in the chain, so any past state of a
  decision is recoverable. [unit-tested]
- **Rovo agent: DecisionDNA Analyst.** A strictly read-only analyst that
  answers "which approved decisions are at risk?", explains any risk score
  factor by factor, traces downstream impact, and lists what owners should
  review - every claim grounded in stored records with citations that open
  the real Jira and Confluence records. Seven GET-only actions; there is no
  code path by which the agent could approve, dismiss or edit anything.
  [unit-tested] [pending live: subject to Rovo activation on the site]
- **Confluence integration.** A native "DecisionDNA Decision Health" macro
  that shows the health of decisions sourced from a page, and a global
  page. Forge storage is documented as scoped per product installation
  (official storage reference), and the dev-site behavior observed so far
  is consistent with that (not independently proven by a cross-product
  write), so for this release the Confluence
  surface is health display only and decision registration happens in Jira
  (issue panel or registry pages). A Jira-primary cross-product bridge is
  designed and ready (docs/CROSS_PRODUCT_STORAGE.md) but is not part of
  this submission. There is no claim of a shared cross-product registry.
  [unit-tested] [pending live]
- **Register in Jira, from anywhere a decision lives.** From the Jira issue
  panel or the pages SPA - every registration is audited with the linked
  source (including Confluence pages) as evidence. (The Confluence macro can also register a decision, but into a separate
  Confluence-side registry; Jira and Confluence do not share one registry.) A one-click demo seed loads a SYNTHETIC-labelled decision so
  evaluators see the full story in minutes. [verified on install: seed]

## How we built it

- Atlassian Forge (Node 24 runtime), TypeScript, Custom Entity Store
  (6 entities, indexed) for all app data. Zero external servers, zero
  egress permissions, 7 OAuth scopes, no broad admin scopes. [unit-tested]
- Deterministic pure-function core (drift rules, risk model, graph, impact,
  timeline, Rovo actions) with no Forge imports - 198 unit tests run
  locally with `node --test`, including concurrency, audit-integrity,
  permission-boundary, pagination and payload-parsing suites. [unit-tested:
  198/198]
- Security by construction: per-user project-access gating on every
  stored-data read (stored data is shared across all users of the product
  installation, so the app checks Jira browse permission as the calling
  user before returning anything), and
  installer identity captured from the app lifecycle event, not from the
  first user to open the app. [unit-tested]
- Idempotent signal writes (fingerprint + fail-if-exists) and a
  per-decision serialized audit writer with jittered conflict retry, so
  duplicate invocations and concurrent triggers never double-raise or fork
  the chain. [unit-tested]

## Challenges (all hit on the real install, all fixed)

- Fixture-vs-reality bugs are the tax on local-only testing: undeclared
  entity names 404, and Jira event timestamps are epoch-millis strings, not
  ISO. Fixed, with regression tests and a manifest/entity parity scan.
  [verified on install]
- Custom Entity Store schemas are additive-only after deploy, so the schema
  had to be right first: named indexes require a range attribute; strings
  are never stored empty.
- The site-admin fallback we wanted for manager-less projects would have
  required a broad admin scope; we redesigned it around the lifecycle
  installer identity plus explicit config instead of widening permissions.
- `ignoreSelf` exists only for Jira triggers; Confluence self-generated
  events are filtered in code via the payload's selfGenerated flag.

## What's next

See docs/COMMERCIAL_ROADMAP.md: Marketplace listing as a separate track
(the judged copy stays licensing-free), decision templates, notification
options, deeper Rovo modules, more signal sources.

## Built and verified status, one line

Local: 198/198 unit tests, TypeScript clean, manifest valid against
@forge/manifest 13.9.1. Install: panel, seed, real-reopen signal,
replay-safety, approval routing and single-issue creation verified at head
88e798c; final-head re-verification, sweep, Rovo and fresh judge-link
install tracked in docs/JUDGING_EVIDENCE.md. A live
two-account run on the production environment (2026-12-07, app 2.11.0, our own test site): a second account that can browse only the KAN space saw only KAN decisions on the global page, registry and review queue, and was denied PAY by Jira. Permission isolation is also covered by automated tests. Not tested: a guest on a paid Guests plan, Rovo chat (not available on the free test site).
