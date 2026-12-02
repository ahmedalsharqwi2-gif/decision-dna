# DecisionDNA - judge quick-start (5 minutes)

Installed the app? These three steps show the core story fastest.
Full walkthrough: docs/DEMO_SCRIPT.md. Full installation guide:
docs/INSTALLATION.md.

Install links: see docs/INSTALLATION.md (Jira-only link is the main one).

## 1. Load the demo decision (about 1 minute)

Prerequisite on a fresh site: create a team-managed Jira space with key
**PAY** and three work items (PAY-1..3); the demo data is fixed to PAY.
Then open PAY-1 and find **DecisionDNA** in the
right sidebar. Click **Load demo data (PAY, synthetic)**.

You should see: a decision card appear ("Demo decision: PAY rollout approved (SYNTHETIC)") with a risk score, its band, and the per-factor
breakdown under it.

## 2. Trigger real drift (about 2 minutes)

In the same project, transition the linked issue PAY-3 from Done back to
To Do (reopen it).

You should see: the panel flags the decision as drifted within the next
event cycle, the risk score and band change, and the breakdown shows
which factor moved. Transition the issue back and forth again: no
duplicate signal appears (writes are idempotent). Then open the project's
DecisionDNA page (Apps -> DecisionDNA) to see the same decision in the
registry, its evidence graph, and its timeline.

## 3. Watch a human decide (about 2 minutes)

Back in the panel, request approval, then confirm the review as a listed
manager.

You should see: exactly one Jira review issue created, labelled
decision-dna and drift-review, and the decision timeline gains the
confirmation entry. Try dismissing without typing a reason: the app
refuses until you give one.

## If you have two more minutes

Ask the DecisionDNA Analyst (Rovo): "Which approved decisions are at
risk?" It answers from the same records with citations that open the real
Jira issues. It is strictly read-only: it cannot approve, dismiss or
change anything. (available once Rovo is enabled on the site)

## Good to know

- All demo content is synthetic and labelled as such.
- Decisions are registered and managed in Jira; the Confluence macro and
  page show decision health (this release is Jira-primary by design).
- The panel is verified on team-managed projects; if you use a
  company-managed project and the panel does not appear, that is a known
  open item, not a failed install (company-managed visibility is still being verified).
