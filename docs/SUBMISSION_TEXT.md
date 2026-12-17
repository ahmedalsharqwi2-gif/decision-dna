> Status note (2026-12-03): the single authoritative current state is docs/COMPLETION_MATRIX.md. Where a tag or row below says pending or not yet verified, check the matrix; it supersedes this file.

# DecisionDNA - Devpost submission text (working copy of the submitted entry)

Status (2026-12-17): the entry IS submitted on Devpost, submitted 2026-12-06
and editable until 2026-12-22 12:00 PT, at
https://devpost.com/software/decisiondna . The live entry is the authority;
this file is the working copy and can lag it where noted below.

Claim tags:
- [unit-tested] - proven by the local test suite (202 tests at the current head)
  (docs/verification/test-output-202-e3ba2ef.txt, npm test run (build + node --test, existing node_modules, not a fresh npm ci) at code commit 45957d0; the delivered head differs from it only in documentation)
- [verified on install] - observed on the real dev-site install
- Items not listed as verified on install are built and unit-tested only (current status: docs/COMPLETION_MATRIX.md)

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
  full-rule live sweep not run on the install]
- Explainable risk: a 0-100 weighted score across six factors with a
  persisted per-factor breakdown and band, shown in the panel and pages.
  [unit-tested] [verified on install: risk factor breakdown with reasons, prod 2.9.0, 2026-12-03]
- Evidence graph, impact analysis, and a decision timeline rebuilt from
  the audit chain. evidence graph [verified on install: prod 2.9.0, 2026-12-03]; impact analysis and timeline views [unit-tested; the impact screen also appears in the video capture]
- Manager approval workflow: only listed managers confirm or dismiss
  (dismissal requires a typed reason); concurrent confirms create exactly
  one Jira review issue. Disclosed exception: a requester who is the sole authorized reviewer may act on their own review, and the audit entry records it as sole authorized reviewer (the video narration says "blocks self-approval" without this exception). [unit-tested]
  [verified on install: single issue creation and final verdict with reason, prod 2.9.0, 2026-12-03;
  concurrency tested by unit tests only. Permission isolation is covered by automated tests (non-manager write rejection, project-access gate) and a live run on production 2.11.0 on 2026-12-07: a second account with access to one space saw only that space's decisions and was denied the other space (site user with space-level access, not a paid-plan Guest; no write attempt as the read-only account). A two-person confirm with two real managers has not been run on production: the only two-account confirm run was on the development environment (dev1, 2026-12-07, temporary uncommitted manager seed), and on production the sole-reviewer path is the one exercised.]
- Hash-chained audit trail: every mutation is append-only, SHA-256
  hash-chained with the payload inside the hash; a separate head anchor detects deletion of the newest entries; not tamper-proof (deleting both entries and anchor is not detected). [unit-tested]
  [verified on install: audit timeline of a full drift cycle; the hash chain itself is unit-tested only, there is no live chain-verification view and no screen in the app runs the check]
- Hourly scheduled sweep for overdue reviews and missed events, with
  cursor pagination and idempotent writes. [unit-tested]
  [verified on install: hourly invocation cadence in console metrics, 2026-12-03; three transient errors in that window are not yet root-caused]
- Confluence surface: a "DecisionDNA Decision Health" macro and a global
  page showing the health of decisions sourced from a page. The Confluence
  registry is separate from the Jira registry (no sync).
  [unit-tested] [verified on install: macro registration from a Confluence page and separate Confluence registry, 2026-12-03; wrong-project refusal and page-edit potential drift are unit-tested only and not shown in the video]

### Technological Implementation

Built entirely on Atlassian Forge (Node 24 runtime, TypeScript): Jira
issue glance, issue panel, project page, global page; Confluence global
page and native macro; scheduled trigger; Jira and Confluence event
triggers; a Rovo agent with seven GET-only actions. All app data lives in
the Forge Custom Entity Store (6 entities, indexed) inside the customer's
tenant: zero external servers, zero egress permissions, 7 OAuth scopes.
[unit-tested] [verified 2026-12-02: forge lint clean, deployed]

The deterministic core (drift rules, risk model, graph, impact, timeline,
Rovo action logic) is a pure-function module with no Forge imports,
covered by 202 unit tests: concurrency, audit-integrity,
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
[unit-tested] [verified on install: views captured 2026-12-03]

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

The submitted video is the 0:59 live screen recording
(https://www.youtube.com/watch?v=gGSOu1FKSdg), captured from a phone browser
on Jira Cloud. It shows the DecisionDNA Forge panel inside a Jira issue: the
decisions list, the synthetic demo decision (PAY rollout), a confirmed
R-REOPEN drift signal with its risk score, and the project selector for the
synthetic demo. Everything shown is synthetic data on a development install.
The recording does not show manager approval, the Rovo agent or the Confluence
surface; those are described above and were verified separately, as their tags
say. The judge test site is Jira only.

A longer cut of 3:07.9 (187.87 s) with English narration and captions exists at
https://youtu.be/M1mXX2XXtuo and is NOT the submitted video. It was assembled
as a disclosed time-lapse of real screenshots, which the organizer flagged on
2026-12-08 as not footage of the app running, so the live recording replaced
it.

### The agent (Best Agents bonus)

The DecisionDNA Analyst is a Rovo agent with seven GET-only actions:
decisions for review, drift signals, risk breakdown, decision details,
decision timeline, impacted decisions, and review queue. It is
structurally read-only (no mutation actions exist to call), answers only
from stored records with citations, applies the asking user's project
permissions to every answer, and never lets free text create a violation
(unit-tested: hostile text in records cannot produce a drift signal). No
prompt-injection test of the Rovo agent itself has been run. [unit-tested for
the rules engine only]
[verified on install: answers and refusal captured 2026-12-02; no live Rovo run on 2026-12-03]

Known limits: Rovo credits on the test site are nearly used up and no further
live Rovo sessions are planned, so the agent's live evidence is the 2026-12-02
captures. The first Rovo attempts that day failed; the root cause is inferred,
not proven.

## Built with

Atlassian Forge (Custom UI, UI Kit, Custom Entity Store, scheduled and
event triggers, Rovo), TypeScript, Node 24 runtime, node --test.

## Installation notes for judges

1. Open the installation link from this submission (developer-console
   sharing link).
2. Sign in and pick the cloud site (admin; a free Jira + Confluence site
   works).
3. Approve the scopes (7 scopes, listed and explained in
   docs/MANIFEST.md; the app makes no external calls).
4. Open any Jira issue: the DecisionDNA panel appears in the sidebar.
   Click "Load demo data (PAY, synthetic)" to seed a labelled synthetic
   demo decision, or register a real one.
5. Explore the project page and global page (Apps -> DecisionDNA), the
   Confluence global page, and the "DecisionDNA Decision Health" macro.
6. Full guide: docs/INSTALLATION.md. Panel verified on team-managed and
   company-managed projects (2026-12-03).

## Try it out / links

- Repository: https://github.com/ahmedalsharqwi2-gif/decision-dna (public, confirmed by the owner 2026-12-03)
- Installation link: entered in the Devpost field "Provide a URL to an
  installation link for the judges and review team to test your application"
  (a signed developer-console link; signed links are never stored in git, see
  docs/INSTALLATION.md). App ID:
  ari:cloud:ecosystem::app/571dcd5e-3f9d-4408-8ddf-4ddaf2331fca
- Video: the live entry carries the 0:59 live screen recording,
  https://www.youtube.com/watch?v=gGSOu1FKSdg . The 3:07.9 screenshot
  time-lapse at https://youtu.be/M1mXX2XXtuo was replaced after the organizer
  flagged screenshot footage on 2026-12-08.


Latest re-run: 202/202 on code commit 45957d0 (npm test, not a fresh npm ci; Node v22.23.5), log in docs/verification/test-output-202-e3ba2ef.txt. Demo video (unlisted, viewable by link, @ProverbCourt): https://www.youtube.com/watch?v=gGSOu1FKSdg (0:59 live recording; the earlier 3:07.9 time-lapse https://youtu.be/M1mXX2XXtuo is superseded)
