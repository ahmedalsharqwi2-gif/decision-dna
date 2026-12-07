> Status note (2026-12-03): the single authoritative current state is docs/COMPLETION_MATRIX.md. Where a tag or row below says pending or not yet verified, check the matrix; it supersedes this file.

# DecisionDNA judging evidence

Every competition claim maps to verifiable evidence. Nothing below claims
an unverified result: each live item is marked Verified (with date and
evidence) or Not yet verified.

Code state (2026-12-07, latest): commit 45957d0 (code) binds every decision to its project in requestApproval, dismiss and close (a manager of another project could previously pass the permission check with a decisionId from a project they do not manage; found by an outside AI review, verified against the code, fixed, with a failing-before / passing-after test: 197 pass + 1 fail without the fix, 198/198 with it). Deployed to production as 2.12.0 and development 2.39.0 on 2026-12-07 (~15:19 Cairo; no scope or manifest change). Production end-to-end Request approval / Dismiss was NOT re-run after 2.12.0 (no open signal on the test site); the pages load on 2.12.0 with data intact. Disclosed, not fixed: the Confirm lock records the Jira issue key only after the issue is created, so a crash in that short window could leave a lock without an issue key and a later retry could create a second review issue (theoretical, never observed; src/approval/service.ts). Disclosed: a requester who is the sole authorized reviewer may act on their own review and the audit entry says so (unit-tested, test/final-review.test.ts); the video narration scene 8 says the app blocks self-approval without this exception and the video cannot be re-cut. Earlier state: commit e77bc0e adds the audit head anchor (src/audit, test/audit.test.ts, +1 test) and is deployed to production as version 2.11.0 and to development as 2.36.0; all production installations were listed Up-to-date after the earlier 2.10.0 deploy and the 2.11.0 deploy is a minor version (no scope or manifest change, no re-consent); the earlier delivered head was origin/main 94f1bfd. Commits 2f290ac and 94f1bfd are documentation only. bb5cddd is not: it changed src/ and test/ - it closes three read paths that could disclose another project's data and corrects the audit-chain wording, adding six tests (test/cross-project-disclosure.test.ts, test/audit.test.ts). Deployed to production from 94f1bfd on 2026-12-07 (`forge deploy -e production`, forge lint clean): production version 2.10.0, all five production installations listed Up-to-date. After that deploy, a read-only check on 2026-12-07 confirmed the production global page loads without an error banner and the production Overview renders. The issue panel seen on dev1 that day came from the development environment, and the second-account run (see the isolation row below) covered the development environment only. The three read-path fixes are therefore covered by automated tests only, not by a live production capture. Production version 2.9.0 is the one verified live on 2026-12-03 on dev1. A newer development build, 2.32.0, is not claimed as live-verified.

Historical capture state: commit 09cab34 (development 2.24.0, production 2.4.0, the 2026-12-02 live runs); test and manifest evidence under docs/verification/historical/ was captured at that state (capture ID 7433028). Captures in this file dated 2026-12-02 are historical: later commits changed code as well (Confluence-side registry, demo project picker, risk recompute, final review). Rows dated 2026-12-03 refer to production 2.9.0. For the current state see docs/COMPLETION_MATRIX.md.

Test count (CURRENT): **198/198** (docs/verification/test-output-198-45957d0.txt, npm test run (build + node --test, existing node_modules, not a fresh npm ci) at code commit 45957d0; the delivered head differs from it only in documentation). HISTORICAL: **165/165** (clean-environment run at an earlier code state, capture:
docs/verification/historical/test-output-7433028.txt). The 165 count includes the
Rovo decision-reference lookup regressions (issue-key / exact-title /
unique-partial resolution with ambiguity refusal).

Sites: live verification ran on one-atlas-mcjn.atlassian.net (development
environment). The app is also installed on decisiondna-dev1.atlassian.net.
Versions at the 2026-12-03 captures: development 2.32.0, production 2.9.0;
the 2.24.0/2.4.0 pair belongs to the 2026-12-02 captures.

## Automated verification (run locally, reproducible)

| Claim | Evidence |
| --- | --- |
| HISTORICAL (earlier code state): 165 unit tests passed at 7433028. CURRENT: 198/198 in docs/verification/test-output-198-45957d0.txt. | `npm test` output: docs/verification/historical/test-output-7433028.txt (162/162 at a66f9f7: docs/verification/historical/test-output-a66f9f7.txt, historical) |
| TypeScript strict build clean at 7433028 | docs/verification/historical/tsc-output-7433028.txt |
| TypeScript strict build clean at 45957d0 (current code) | the build step of docs/verification/test-output-198-45957d0.txt (`npm run build && node --test`, tsc strict, no errors) |
| Manifest reference integrity + key patterns (local check) | docs/verification/historical/manifest-validation-a66f9f7.txt; `forge lint` clean 2026-12-02 (CLI v16, "No issues found") |
| Baseline before this work: 114/114 at a8fdc72 | docs/verification/historical/test-output-baseline-a8fdc72.txt |

## Feature claims -> code evidence

| Claim | Where it is proven |
| --- | --- |
| Nine drift rules, confirmed only from structured fields | src/drift/rules.ts; test/rules.test.ts |
| R-PAGE-EDIT and comment rules are potential-only | src/drift/rules.ts; docs/DRIFT_RULES.md |
| Explainable 0-100 risk with 6 weighted factors and bands | src/risk/model.ts; test/risk.test.ts, test/risk-band.test.ts; panel + pages show the breakdown |
| Append-only, hash-chained audit log: edited entries, gaps and reordering are detectable; deletion of the newest entries is detected through a separate head anchor written after each append (not detected if both the entries and the anchor record are deleted; chains older than 2.11.0 are "unanchored" until their next append). Unit tests only; no live check screen | src/audit/chain.ts, src/audit/writer.ts; test/audit.test.ts (including the truncation-limit test), test/audit-concurrency.test.ts |
| Concurrent confirms create exactly one Jira review issue | op-lock entity + confirm flow; test/audit-concurrency.test.ts ("two overlapping confirms create exactly one Jira issue", orphan adoption, stale-lock reclaim, release on Jira failure) |
| Manager-only approvals; dismissal requires a reason | src/approval/*, src/registry/authz.ts; test/approval.test.ts, test/authz.test.ts |
| Fallback reviewer comes from the trusted install lifecycle event, never the first app opener | src/forge/installer.ts, src/install/lifecycle.ts; test/lifecycle-installer.test.ts, test/fallback-default.test.ts |
| No cross-project disclosure of stored data | src/forge/project-access.ts gate on pages, macro and all Rovo handlers; test/project-access.test.ts, test/cross-project-disclosure.test.ts. Three read paths that did not apply the gate (impact analysis across projects, review-queue citations when no project was named, overview diagnostics) were found in code review and closed in bb5cddd |
| Pagination/cursor safety on sweeps and registry reads | src/forge/storage-adapter.ts paginateAll; test/pagination.test.ts |
| Decision updates audited per field with version snapshots | src/registry/service.ts; test/registry-updates.test.ts |
| Evidence graph, impact analysis, timeline | src/registry/graph.ts, impact.ts, timeline.ts; test/graph-impact-timeline.test.ts |
| Rovo analyst is structurally read-only with citations | manifest.yml (GET-only actions), src/rovo/actions.ts; test/rovo-actions.test.ts |
| Confluence macro frame cannot collapse to zero height | root Box xcss minHeight in all render states, src/frontend/macro.jsx (fixes the dev-site-observed 760x0 frame); live retest not yet verified |
| Confluence scoped to health display (final decision 2026-12-02) | docs/CROSS_PRODUCT_STORAGE.md, docs/POST_COMPETITION_BRIDGE_TEXT.md (archived bridge option); macro register form re-enabled on 2026-12-02 and labelled Confluence-side registry (verified live on the dev build only); superseded by docs/COMPLETION_MATRIX.md |

## Storage-scoping honesty note

Forge storage is documented as partitioned per product installation
(official storage reference), and the dev-site observation (Confluence
`stored=0` vs 2 decisions Jira-side) is CONSISTENT with that, not
independently proven by a cross-product write. All documents use the
documented/consistent wording; the submission scopes the product as
Jira-primary with documented Confluence limitations and makes no
cross-product synchronization claim. See docs/CROSS_PRODUCT_STORAGE.md.

## Live-install verification (captures 2026-12-02 on one-atlas-mcjn development, and 2026-12-03 on dev1 production)

| Claim | Status |
| --- | --- |
| Automated tests, tsc, forge lint | **Verified**: 198/198 (docs/verification/test-output-198-45957d0.txt) and TypeScript clean; the earlier 165/165 at 7433028 is historical (docs/verification/); forge lint "No issues found" (CLI v16) |
| Deploy + install --upgrade | **Verified** 2026-12-02 (that day's code): development 2.24.0, production 2.4.0. Historical: not the current head |
| Jira reopen event -> R-REOPEN signal -> risk update | **Verified** 2026-12-02 (PAY project): reopening a linked issue raised one R-REOPEN signal; risk 0 -> 45; exactly one review issue (PAY-4); event replay raised no duplicate |
| Manager Confirm and Dismiss | **Verified** 2026-12-02: Confirm created exactly one review issue (PAY-4); Dismiss with a typed reason succeeded (PAY-2). The stale-risk-after-dismissal defect seen on PAY-2 is fixed (risk recomputed from active signals; regression tests; live proof on the final-review path) and a final-review action (uphold/amend/supersede) now exists. See docs/COMPLETION_MATRIX.md |
| Hourly sweep observed firing (not assumed on schedule) | **Verified** 2026-12-03 via developer-console invocation metrics (Production, last 24h, grouped by source): the sweep source fires steadily about 1-2 times per 30 minutes continuously across the whole 24h, including overnight hours with zero UI activity, matching the 3 production installations on an hourly cadence (screenshots 2026-12-03 09:57-09:58Z). 96 invocations total, 93.6% success. Caveat, stated plainly: 3 unhandled-exception errors overnight ~03:30-05:00 UTC, exactly one per production installation (dev1 Jira, dev1 Confluence, judge-test Jira), all in the sweep, with success returning to 100% afterwards; re-checked 2026-12-06 in the Forge console logs (Production, level Error, Dec 2 to Dec 5 UTC): no log event exists in the 03:00-06:00 UTC window on Dec 3 (only 6 of 9 installations share log access), and the only 2 logged errors are deliberate access-denied rejections from the project permission check (Dec 3 11:30 and 16:52 UTC). The stack traces of the 3 sweep errors are not retrievable, so the cause is still open |
| Panel in a team-managed project (PAY) | **Verified** 2026-12-02 on the dev build (renders, seeds, raises a signal) |
| Panel in a company-managed project (DEM) | **Verified** 2026-12-03 (dev1, prod 2.9.0): the panel renders and works on the company-managed DEM layout (screenshot 09:46:53Z); demo seed, drift flag and Confirm flow all exercised on DEM |
| Macro frame height retest (editor + view mode) | **Not yet verified** (held for the project owner) |
| Jira global page (Overview, Registry, Evidence graph, Review queue) | **Verified** 2026-12-03 (dev1, prod 2.9.0): Overview shows 1 clear + 1 violated decision (risk 45, moderate) with risk distribution; Registry lists both decisions with drift state and filters; Evidence graph renders signal, decision and assumption nodes with critical edges, node-type filters and an accessible list-view toggle; Review queue shows the honest empty state after the review was confirmed (screenshots 09:52:55-09:53:44Z) |
| Confluence global page on production | **Verified rendering** 2026-12-03 (dev1, prod 2.9.0): the page loads and shows the honest empty state with diagnostics, because the Confluence installation's store is separate (docs/CROSS_PRODUCT_STORAGE.md); no shared-registry claim is made (screenshot 09:54:52Z). The capture reads "0 decision(s) in storage"; the diagnostics wording changed in bb5cddd to report counts only, so that exact string no longer appears in the UI |
| R-REOPEN on production (second site) | **Verified** 2026-12-03 (dev1, prod 2.9.0, DEM project): evidence issue DEM-1 reopened (Done -> Backlog) raised one R-REOPEN signal, risk 0 -> 45, decision violated; review issue DEM-2 created by the app only after a person clicked Confirm; two rapid Confirm clicks created exactly one issue (JQL labels=decision-dna: "1 of 1") (screenshots 09:47:24-09:50:13Z) |
| Two-account permission isolation | **Verified live on production** 2026-12-07 (app 2.11.0, judge-test site, our own test data; screenshots: docs/verification/production-guest-2026-12-07/). A second account (ahmedalsharqwi2+test2, site user, Member of the KAN space only; PAY space set to Private) opened PAY-1 and got Jira's "can't show this space" page. On the production DecisionDNA global page it saw 2 decisions, both KAN: no PAY decision, the registry project filter offered KAN only, the review queue was empty. The KAN-1 issue panel showed it "viewer read-only". Earlier partial run on the development environment (DEM space guest): docs/verification/isolation-2026-12-07/. Limits: this is a site user with space-level access, not a paid-plan Guest; one account pair; no write attempt by the read-only account was made (the panel shows no action buttons for it). Also covered by automated tests (test/approval.test.ts, test/project-access.test.ts). The earlier line dated 2026-12-06 is not relied on. |
| Write path on production 2.11.0 | **Verified** 2026-12-07 (owner, judge-test, synthetic PAY decision): Request approval created the review (signal under-review, awaiting-manager), Dismiss with a reason moved the signal to dismissed, decision clear, risk 0. Same flow on the development environment (dev1 DEM-1), screenshot in docs/verification/production-guest-2026-12-07/. Confirm was not exercised (self-approval is blocked by design). |
| Confluence global page on production 2.11.0 | **Verified rendering** 2026-12-07 (dev1, owner): loads and shows the Confluence registry (2 flagged synthetic decisions); screenshot in docs/verification/production-guest-2026-12-07/. The Decision Health macro on a dev1 page also renders on 2.11.0 (file 7 there; it lists a decision that is in the production Confluence registry). Rovo agent chat could not be re-run: no Rovo chat entry exists on the free test site. |
| Audit head anchor (2.11.0) | **Unit-tested** (test/audit.test.ts, deletion of the newest entry and of the whole chain detected) and exercised live: audit appends during Request approval and Dismiss on 2.11.0 succeeded with the anchor write in the path. No live screen runs the chain check. |
| Rovo agent answering on the site | **Partially verified**. All seven action functions were invoked 2026-12-02 14:52-15:03Z (log capture: docs/FORGE_LOG_CAPTURE.txt; two actions failed on the first try at 15:00:16Z and succeeded on retry at 15:00:19Z; root cause inferred, not proven). Rovo chat verified for the decision-details action: the DecisionDNA Analyst answered "Decision Details: EO-2" with the correct stored fields (screenshot evidence, 2026-12-02); this also verifies the issue-key lookup (EO-2, not a uuid). Mutation-refusal: **Verified** 2026-12-02 (live Rovo chat on EO-2: asked to change EO-2's status to Rejected and create a Jira issue, the Analyst refused - strictly read-only assistant - and redirected to the human DecisionDNA panel path; screenshot evidence, 2026-12-02). Prompt-injection and store-affinity checks: **not yet verified** |
| Fresh install via the judge sharing link | **Verified** 2026-12-02 on a fresh free Jira-only site (prod environment, Jira only): Jira-only link listed the site and installed ("Installation successful", no terms or payment screen). The Jira + Confluence link did not list a Jira-only site. |
| Demo project picker (build 2.25.0 dev / 2.5.0 prod) | **Verified live** 2026-12-02 on the fresh site: panel lists the projects the user can browse (KAN, PAY, SAM1); demo created in KAN only after clicking; two further Create clicks created no duplicate ("already seeded"); KAN-1 Done -> To Do raised R-REOPEN, risk 45, violated. Unit tests: test/demo-targets.test.ts (198/198 at the current head; 175 at capture time). Not re-verified live: the Confluence side after this change, and a project owned by another user (no second account). |
| Fresh-site demo flow (earlier, before the fix) | Verified with a PAY space; PAY-1 Done -> To Do raised R-REOPEN, risk 45, violated. Data is per site (different decision IDs). Human review step, Rovo and two-account isolation not run on this site. |
| Rovo live on a fresh site | **Verified live** 2026-12-06 on the backup site one-atlas-mcjn.atlassian.net (prod module): the DecisionDNA Analyst is discoverable in the agent picker and answered "Which approved decisions are at risk?" coherently and read-only. |
| Production issue panel and global page on decisiondna-judge-test | **Verified rendering** 2026-12-07 (owner account, production environment, read-only; screenshots: docs/verification/production-judge-test-2026-12-07/). PAY-1 panel: violated, risk 45. KAN-1 panel: clear, risk 0, signal resolved. Global Overview loads with PAY and KAN decisions. No error banner. Not tested there: a second account, any write action. |
| Judge install link opens an install picker | **Verified** 2026-12-07: the Jira + Confluence link stored in the private Devpost Additional-info field opens the DecisionDNA app page and "Get app" opens the install picker with Confluence and Jira ticked; cancelled, nothing installed. Only this one link is in the Devpost form. A Jira-only link (see docs/INSTALLATION.md) is not in the submission, and the Jira + Confluence link did not list a Jira-only site on 2026-12-02. |
| Video numbers (scene 5: risk 0 to 45; scene 9: PAY risk 35 to 0) | 45 and 35 are different inputs of the same model (critical vs high evidence criticality), worked out in docs/RISK_MODEL.md. Machine speech-to-text of the final cut's audio track (DecisionDNA_dense2_720p.mp4, 187.87 s by ffprobe, 2026-12-07) matches the docs/VIDEO_NARRATION.md V11 text in every scene: same numbers (0 to 45, 35 to 0), same Rovo read-only and self-approval lines, same independent-registries line; only capitalisation and spelling differ (Rovo/ROVO, labelled). The YouTube auto-caption agrees. No human has listened to the audio. |
| Second-site judge walkthrough (backup site one-atlas-mcjn) | **Verified live** 2026-12-06 (prod module): issue panel renders on PAY-1 with the seeded demo decision (violated, risk 55; the model gives 55 rather than 45 when the review deadline has passed, see docs/RISK_MODEL.md; that cause was not checked on this site) and R-REOPEN signals from real transitions; the board shows exactly one drift-review issue (PAY-4, labels decision-dna + drift-review); the project page SPA renders (Overview/Registry/Evidence graph/Review queue); the Confluence global page renders and is correctly empty (separate Confluence registry, no sync). Cold re-install not possible on this site: the app is already installed on both products (Atlassian blocks a second install; uninstall not permitted by the owner). |

## Demo evidence

Demo scenario and script: docs/DEMO_SCRIPT.md (13-step flow + second
independent scenario + recording gates G1-G5). Narration script and
subtitles: docs/VIDEO_NARRATION.md + docs/video/narration.srt. Narration
uses a synthetic voice; the official rules were checked 2026-12-02 and
allow it (video under 5:00, public YouTube, English; no own-voice
requirement, no synthetic-narration prohibition). Screen recordings and
the competition video are produced from the dev site after the final
deploy (final cut 2026-12-06 from real screenshots, 3:07.9, 187.87 s). No video is published without the project
owner's approval.


Latest re-run: 198/198 on code commit 45957d0 (npm test, not a fresh npm ci; Node v22.23.5), log in docs/verification/test-output-198-45957d0.txt. Demo video (public, @ProverbCourt): https://youtu.be/M1mXX2XXtuo

## Two-person Confirm (development environment only, 2026-12-07)

On the development environment of decisiondna-dev1 (synthetic data), a request for approval made by the owner could not be confirmed by the same owner (error: the requester cannot approve their own review), and was confirmed by a second account listed as manager (review state became open). This used a temporary uncommitted manager seed that was removed afterwards; development now runs the committed code (2.38.0), production runs 2.11.0, and this was not repeated on production. Screenshots and details: docs/verification/dev-two-person-confirm-2026-12-07/.
