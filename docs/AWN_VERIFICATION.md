# DecisionDNA - integrator (Awn) verification runbook, final head

Run against the FINAL head (delivered as a git bundle; apply with
`git fetch <bundle> dev/decision-dna:dev/decision-dna` or clone from it).
Every step lists the exact command and the expected result. Paste outputs
back verbatim. Work only: no tokens, no account data beyond accountIds
already visible in Jira.

## A. Static gates (local, 5 min)

```sh
npm ci && npm run build && npm test
```
Expected: `pass 165`, `fail 0` at the merged head (the earlier 162 capture predates the three Rovo-lookup regression tests). (Reference capture:
docs/verification/test-output-final.txt.)

```sh
forge lint
```
Expected: no errors (the manifest validates locally against
@forge/manifest 13.9.1; lint with CLI v16 is the final gate). If lint
complains about any rovo module, your CLI is older than v16 - upgrade.

## B. Deploy + install

```sh
forge deploy --environment development
forge install --upgrade --site decisiondna-dev1.atlassian.net --product jira
forge install --upgrade --site decisiondna-dev1.atlassian.net --product confluence
# Sites (integrator-reported 2026-12-02): installs live on
# decisiondna-dev1.atlassian.net; live verification runs on
# one-atlas-mcjn.atlassian.net (development env).
```
Expected: deploy succeeds; install reports the new version. Watch for the
lifecycle trigger in `forge logs`: one line from `recordFromLifecycle`
(function `lifecycle-install`). If the installer was already recorded at an
earlier install, the log outcome is `kept` - that is correct, first-wins.

## C. Smoke (5 min)

1. Open any PAY issue: the DecisionDNA glance + panel render. Click
   "Load demo data (PAY, synthetic)": panel shows the seeded decision with
   risk score, band and per-factor breakdown.
2. Apps -> DecisionDNA (Jira global page) and the project page: overview,
   registry, evidence graph (zoom/pan work), review queue render with data.
3. Confluence: global page at route `decisiondna` renders; insert the
   "DecisionDNA Decision Health" macro on the DEC demo page: it renders.

## D. Drift E2E (10 min)

1. Transition PAY-1 Done -> To Do. Expected in `forge logs`: exactly one
   new-signal line for the demo decision (R-REOPEN, confirmed).
2. Replay the same transition. Expected: NO new signal (idempotent).
3. Panel: decision shows violated tone, risk score increased, band updated,
   breakdown reflects the violation factor.
4. Edit the DEC demo page (change its dated sentence), save. Expected: a
   potential-only R-PAGE-EDIT signal (kind: potential), no violation.
5. Note the actual time until the hourly sweep next fires (from logs) -
   record the real interval; do not assume 60 minutes.

## E. Approval workflow (15 min, needs the second test account)

1. As the NON-manager account: panel approval buttons are absent/disabled;
   calling `confirm` via any path fails authorization.
2. As the manager (or installer-fallback if no managers configured):
   Request approval -> review routes; Confirm -> exactly one Jira issue,
   summary "[DecisionDNA] Drift review: ...", labels decision-dna and
   drift-review.
3. Confirm again: rejected, no second issue.
4. Dismiss without a reason: rejected. With a reason: succeeds, reason
   stored on the review record and in the audit timeline.
5. Update assumptions: signal resolves, review closes, timeline shows the
   audited change.
If no second account is available, record that explicitly - multi-user
verification stays open, not claimed.

## F. Rovo (10 min)

1. Confirm Rovo is activated on the site. CAVEAT (ROVO-1239): if Rovo was
   activated AFTER the app install, the agent stays unavailable until a
   redeploy or reinstall - do that first.
2. In Rovo, ask: "Which approved decisions are at risk?"
   Expected: the demo decision, risk score + band, citations linking to the
   real PAY issue. Try "Explain the risk breakdown for <decision id>".
3. Confirm the agent never offers to approve/dismiss/edit (read-only).

## G. Judge-link install (10 min, after A-F pass)

1. `forge install` sharing: create the developer-console installation link.
2. In an incognito profile with a separate Atlassian account, install from
   that link onto a fresh free site.
3. Expected: install completes; panel renders; seed works; lifecycle event
   records that site's installer.
This is the only proof of judge-install readiness - the dev-site install
does not stand in for it.

## Report back

Paste: lint result, deploy/install output, the forge-log lines for C/D/E/F,
screenshots of C1-C3, E2, F2, G3, and the observed sweep interval. Any
deviation from "Expected" is a defect - report it, do not patch around it.
