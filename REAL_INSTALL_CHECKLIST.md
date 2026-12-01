# DecisionDNA — real-install verification checklist (dev site)

For the integrator to run against the development install of v2.0.0
(head 4d66b6f). Every step lists the expected result and EXACTLY what to
paste back. Work only: no tokens, no account data beyond accountIds already
visible in Jira.

One honest limitation up front: the deployed build has NO decision-creation
entry point (that UI is Tier 3). Sections A-D verify everything that works
without seed data. Section E (signals, approvals, fallback routing end to
end) needs at least one seeded decision + evidence + signal, so it is marked
BLOCKED with two concrete options.

---

## A. Storage entities and indexes

### A1. Index status
Run:

    forge storage entities indexes list -e development

Expected: all indexes ACTIVE. The manifest declares 10 custom indexes
(decision: status, sourcePageId, by-project-status, by-review-deadline;
evidence: refId, by-decision; drift-signal: state, by-decision;
review: by-signal; decision-event: by-decision) plus the 5 automatic
by-key indexes. Note: indexing takes a minimum of ~5 minutes after deploy;
until ACTIVE, installs on new sites are blocked (already installed, so this
is a status check only).

Paste back: the full table output.

## B. Jira issue panel (no seed data needed)

### B1. Panel renders the empty state
Open any Jira issue on the dev site, open the panel via the DecisionDNA
button / ••• menu.

Expected: the panel loads and shows the text
"This issue is not linked to any recorded decision."
This single render exercises: UI Kit bundle, panel resolver, KVS entity
query on the evidence index, config load, and the installer-capture write.

Paste back: a screenshot of the rendered panel.

### B2. Resolver logs are clean
Immediately after B1, run:

    forge logs --since 15m -e development

Expected: log entries for the panel-resolver invocation, no stack traces,
no STORAGE or permission errors.

Paste back: the log lines covering the invocation window.

## C. Trigger events (no seed data needed; empty-data behavior)

### C1. Jira issue trigger
Create a new Jira issue in any project, then edit its status once.

Expected in `forge logs`: the issue-events function invoked twice (created,
then updated), no errors, and NO "decision-dna: N new signal(s)" lines
(nothing is linked to any decision yet).

Paste back: the log lines for both invocations.

### C2. Confluence page trigger
Create a Confluence page, then edit it once.

Expected in `forge logs`: the page-events function invoked, no errors.
(The manifest deliberately has no ignoreSelf on this trigger; the handler
skips selfGenerated events in code. No app-authored pages exist yet, so
this step only verifies clean invocation.)

Paste back: the log lines.

### C3. Hourly sweep
At the top of any hour, or after waiting for the next hourly fire:

Expected in `forge logs`: the sweep function invoked, no errors. With
watchedProjects empty by default it is a no-op.

Paste back: the log line.

## D. Fallback reviewer capture (indirect for now)

### D1. Capture happens on first panel load
Step B1 already recorded the first invoking accountId as the installer
(top-level KVS key `config#installer`). There is no CLI to read KVS values,
so direct observation arrives with Section E: an approval request on a
manager-less project must route to `fallback` with the installer as the
only recipient.

Expected: nothing to observe yet; do not report a problem here.

Paste back: nothing (covered by E when unblocked).

## E. Signals, approval workflow, Jira issue creation — BLOCKED on seed data

These steps need one decision, one linked evidence record, and one open
signal in storage. Nothing deployed can create a decision (creation UI is
Tier 3), so E1-E4 CANNOT run against v2.0.0.

Options, integrator's choice:
1. We ship a dev-only seed function in the next bundle (a webtrigger that
   writes a labelled synthetic decision + evidence + signal; free, no new
   scopes, clearly marked dev-only). Then E1-E4 run fully.
2. Defer E to Tier 3, when the creation UI exists.

When unblocked, the checks are:

- E1. Link the seeded evidence issue to a real Jira issue, reopen that
  issue (Done -> To Do). Expected: one `decision-dna: 1 new signal(s)`
  log line; replaying the same event produces NO second line (idempotency).
- E2. Reload the panel on that issue. Expected: the seeded decision section
  appears with a red/violated tone and the signal row, severity first.
- E3. Request approval as a non-manager on a project with no configured
  managers. Expected: routing `fallback`, sole recipient = the accountId
  captured in D1 (the installer). As a stranger, Confirm/Dismiss must fail
  with an authorization error; as the installer they must succeed.
- E4. Confirm as the authorized reviewer. Expected: exactly one Jira issue
  created by the app, summary starting `[DecisionDNA] Drift review:`,
  labels `decision-dna` and `drift-review`; a second Confirm fails with a
  state error and creates NO second issue.

Paste back when run: `forge logs` excerpts for E1, a panel screenshot for
E2, the authorization failure message and success result for E3, and the
created issue key plus the second-confirm error for E4.

---

## What to send back in one message

A1 table; B1 screenshot; B2, C1, C2, C3 log excerpts; and, if option 1 is
chosen, the E1-E4 evidence after we ship the seed function.
