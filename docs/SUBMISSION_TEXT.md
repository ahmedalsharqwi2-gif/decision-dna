# DecisionDNA - Devpost submission text (DRAFT for Ahmed's review; NOT submitted)

Submission stays gated on Ahmed's explicit personal approval. This is the
complete form text, pre-drafted so the final pass is find-and-fill.

Claim tags:
- [unit-tested] - proven by the local 162-test suite (captured at a66f9f7;
  head 4ce9988 differs by docs only, same code, 162/162 re-run green)
- [verified on install] - observed on the real dev-site install
- [PENDING LIVE: X] - built and tested; the tag is replaced by the live
  result when integrator checklist item X lands (see the gap-analysis
  checklist: A baseline+deploy, B macro retest, C Jira matrix, D sweep,
  E concurrency, F second account, G production+judge link, H demo
  footage, I Rovo, J lifecycle log)

---

## Project name

DecisionDNA

## Tagline (one line)

Watches the decision itself: deterministic drift detection, explainable
risk, and human-approved review, inside Jira and Confluence.

## Category

Apps for Software Teams. Bonus: Best Agents (rovo:agent, DecisionDNA
Analyst).

## Description

### The problem

Teams write decisions in Confluence pages and Jira comments, and reality
quietly moves on: a requirement is reopened, a dependency blocked, a
release date slips. Nobody re-reads the decision. Weeks later the team
ships something the original decision would never have approved.

### What DecisionDNA does

DecisionDNA records decisions as first-class, versioned records, links
them to the evidence they rest on, and raises a drift signal the moment
structured facts contradict them. A signal never auto-resolves: a listed
project manager reviews it, and every step lands in an append-only,
hash-chained audit log.

- Nine deterministic drift rules: six confirmed-drift rules (evidence
  issue reopened, blocker dependency blocked, requirement removed from
  scope, release deadline changed, assumption invalidated, review overdue)
  and three potential-only rules that go to human review. Confirmed
  signals come only from structured event fields; free text, however
  hostile, can never create a violation. [unit-tested]
  [verified on install: R-REOPEN fired from a real reopen, replay-safe;
  full-rule live sweep PENDING LIVE: C, D]
- Explainable risk: a 0-100 weighted score across six factors with a
  persisted per-factor breakdown and band, shown in the panel and pages.
  [unit-tested] [PENDING LIVE: C]
- Evidence graph, impact analysis, and a decision timeline rebuilt from
  the audit chain. [unit-tested] [PENDING LIVE: C]
- Manager approval workflow: only listed managers confirm or dismiss
  (dismissal requires a typed reason); concurrent confirms create exactly
  one Jira review issue. [unit-tested]
  [verified on install: single issue creation at head 88e798c;
  re-verification PENDING LIVE: C, E, F]
- Tamper-evident audit chain: every mutation is append-only, SHA-256
  hash-chained with the payload inside the hash. [unit-tested]
  [PENDING LIVE: E]
- Hourly scheduled sweep for overdue reviews and missed events, with
  cursor pagination and idempotent writes. [unit-tested]
  [PENDING LIVE: D]
- Confluence surface: a "DecisionDNA Decision Health" macro and a global
  page showing the health of decisions sourced from a page.
  [unit-tested] [PENDING LIVE: B]

### Technological Implementation

Built entirely on Atlassian Forge (Node 24 runtime, TypeScript): Jira
issue glance, issue panel, project page, global page; Confluence global
page and native macro; scheduled trigger; Jira and Confluence event
triggers; a Rovo agent with seven GET-only actions. All app data lives in
the Forge Custom Entity Store (6 entities, indexed) inside the customer's
tenant: zero external servers, zero egress permissions, 7 OAuth scopes.
[unit-tested] [PENDING LIVE: A - forge lint + deploy record]

The deterministic core (drift rules, risk model, graph, impact, timeline,
Rovo action logic) is a pure-function module with no Forge imports,
covered by 162 unit tests: concurrency, audit-integrity,
permission-boundary, pagination, payload-parsing. [unit-tested]

Known limitation, stated plainly: Forge storage is documented as scoped
per product installation, so this release is Jira-primary: decisions are
registered and managed in Jira, and the Confluence surface is health
display only. A Jira-primary bridge is designed and archived as a
post-competition option. No cross-product synchronization is claimed.

### Design

The issue panel shows band, breakdown and required actions at a glance;
the project and global pages (Custom UI SPA) carry the registry, graph,
impact, timeline and review queue with explicit empty, loading, error and
permission states; the graph is keyboard-accessible with a list fallback.
[unit-tested] [PENDING LIVE: C, visual check]

### Potential Impact

Decision drift is an everyday, invisible failure mode for software teams:
the decision record exists, but nothing watches it. DecisionDNA makes
drift visible the moment structured facts change, routes it to a named
human, and keeps the whole history auditable, using only tools the team
already lives in.

### Innovation/Idea

Decisions as first-class, versioned, audited records with deterministic
drift rules, an explainable risk model, and a strictly read-only analyst
agent that answers with citations to the real Jira and Confluence records.
Confirmed drift never comes from free text, so hostile or accidental
comment content cannot manufacture a violation. [unit-tested]

### Presentation

4:20 demonstration video (under the 5:00 limit) with English narration and
subtitles, showing the complete flow: register, link evidence, trigger
real drift, risk change with explanation, graph, impact, Rovo explanation,
manager approval, exactly one review issue, timeline and audit history,
plus a second independent scenario. [PENDING LIVE: H]

### The agent (Best Agents bonus)

The DecisionDNA Analyst is a Rovo agent with seven GET-only actions:
decisions for review, drift signals, risk breakdown, decision details,
decision timeline, impacted decisions, and review queue. It is
structurally read-only (no mutation actions exist to call), answers only
from stored records with citations, applies the asking user's project
permissions to every answer, and is tested against prompt-injection
content planted in Jira and Confluence records. [unit-tested]
[PENDING LIVE: I - activation owner-approved 2026-12-02 16:03 Cairo]

## Built with

Atlassian Forge (Custom UI, UI Kit, Custom Entity Store, scheduled and
event triggers, Rovo), TypeScript, Node 24 runtime, node --test.

## Installation notes for judges

1. Open the installation link from this submission (developer-console
   sharing link). [PENDING LIVE: G - link + fresh-site install test]
2. Sign in and pick the cloud site (admin; a free Jira + Confluence site
   works).
3. Approve the scopes (7 scopes, listed and explained in
   docs/MANIFEST.md; the app makes no external calls).
4. Open any Jira issue: the DecisionDNA panel appears in the sidebar.
   Click "Load demo data (PAY, synthetic)" to seed a labelled synthetic
   demo decision, or register a real one.
5. Explore the project page and global page (Apps -> DecisionDNA), the
   Confluence global page, and the "DecisionDNA Decision Health" macro.
6. Full guide: docs/INSTALLATION.md. Panel verified on team-managed
   projects; company-managed project visibility is under investigation
   [PENDING LIVE: C].

## Try it out / links

- Repository: https://github.com/ahmedalsharqwi2-gif/decision-dna
- Installation link: [PENDING LIVE: G]
- Video: [PENDING LIVE: H - public YouTube, added at submission time only
  with Ahmed's approval]
