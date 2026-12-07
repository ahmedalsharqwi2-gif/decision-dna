# DecisionDNA - 3-minute judge test script

The fastest path to see DecisionDNA work end to end after installing.
Times are generous; the whole run fits in three minutes. Full guide:
docs/INSTALLATION.md; the long demo (13 steps + second scenario):
docs/DEMO_SCRIPT.md; the 5-minute version: docs/JUDGE_QUICKSTART.md.

Prerequisite: the app is installed via the submission's installation link
and you are an admin on the site. The demo works in any
project you can browse (it needs at least one work item). The Devpost Additional-info field carries both the Jira + Confluence link and the Jira-only link; the picker hides sites
missing a product named in the link, so a Jira-only site is not listed by it
(see docs/INSTALLATION.md and docs/JUDGING_EVIDENCE.md).

## Minute 1 - See a decision (0:00-1:00)

1. Open any work item.
2. Find **DecisionDNA** in the right sidebar, click **Load demo data
   (synthetic)**, choose a project and click **Create demo data in <KEY>**.

Expected: a decision card appears - "Demo decision: <KEY> rollout approved
(SYNTHETIC)" - with a 0-100 risk score, its band, and a per-factor
breakdown. [verified on install: seed flow]

## Minute 2 - Watch drift happen (1:00-2:00)

3. Open one of the project's first three work items, move it to Done, then from Done back to To Do.
4. Return to the issue in step 1 (or refresh the panel).

Expected: the decision is flagged as drifted, the risk score and band
have moved, and the breakdown shows the violations factor driving the
change. Transition it again if you like: no duplicate signal appears.
[verified on install: R-REOPEN fired from a real reopen, replay-safe, 2026-12-02]

## Minute 3 - See the human decision (2:00-3:00)

5. In the panel, request approval, then confirm the review (as a listed
   manager).
6. Open the review issue the app just filed.

Expected: exactly one Jira issue, labelled decision-dna and drift-review,
and a new confirmation entry in the decision's timeline. [verified on install: single issue creation 2026-12-02; concurrent-confirm
and two-account splits not yet verified live]

## Optional extras (not needed for the 3 minutes)

- Apps -> DecisionDNA: registry, evidence graph, impact analysis,
  timeline, review queue.
- Rovo, ask the DecisionDNA Analyst "Which approved decisions are at
  risk?": a cited, read-only answer (partially verified 2026-12-02).

## Known limitations (stated, not hidden)

- This release is Jira-primary: registration and management happen in
  Jira; the Confluence macro and page show decision health only.
- Panel verified on team-managed projects; company-managed visibility is
  an open item.
