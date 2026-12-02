# DecisionDNA judging evidence

Every competition claim maps to verifiable evidence. Items marked
**PENDING LIVE** require the integrator's deploy + verification run on the
dev site; nothing below claims an unverified result.

Current verified head: **7433028** (2026-12-02; mainline merge of the
integrator's 09cab34 code). Test count: **165/165** (clean-env run:
docs/verification/test-output-7433028.txt; the earlier 162/159/114
figures were intermediate counts, reconciled in docs/COMPLETION_MATRIX.md).
The +3 tests are the Rovo decision-reference lookup regressions
(issue-key / exact-title / unique-partial resolution with ambiguity
refusal), reviewed and merged from the integrator's branch.

## Automated verification (run locally, reproducible)

| Claim | Evidence |
| --- | --- |
| 165 unit tests pass at 7433028 | `npm test` output: docs/verification/test-output-7433028.txt (162/162 at a66f9f7: docs/verification/test-output-a66f9f7.txt, historical) |
| TypeScript strict build clean at 7433028 | docs/verification/tsc-output-7433028.txt |
| Manifest reference integrity + key patterns (local check) | docs/verification/manifest-validation-a66f9f7.txt; final gate `forge lint` **PENDING LIVE** |
| Baseline before this work: 114/114 at a8fdc72 | docs/verification/test-output-baseline-a8fdc72.txt |

## Feature claims -> code evidence

| Claim | Where it is proven |
| --- | --- |
| Nine drift rules, confirmed only from structured fields | src/drift/rules.ts; test/rules.test.ts |
| R-PAGE-EDIT and comment rules are potential-only | src/drift/rules.ts; docs/DRIFT_RULES.md |
| Explainable 0-100 risk with 6 weighted factors and bands | src/risk/model.ts; test/risk.test.ts, test/risk-band.test.ts; panel + pages show the breakdown |
| Append-only, hash-chained audit log (tamper-EVIDENT, not tamper-proof) | src/audit/chain.ts, src/audit/writer.ts; test/audit.test.ts, test/audit-concurrency.test.ts |
| Concurrent confirms create exactly one Jira review issue | op-lock entity + confirm flow; test/audit-concurrency.test.ts ("two overlapping confirms create exactly one Jira issue", orphan adoption, stale-lock reclaim, release on Jira failure) |
| Manager-only approvals; dismissal requires a reason | src/approval/*, src/registry/authz.ts; test/approval.test.ts, test/authz.test.ts |
| Fallback reviewer comes from the trusted install lifecycle event, never the first app opener | src/forge/installer.ts, src/install/lifecycle.ts; test/lifecycle-installer.test.ts, test/fallback-default.test.ts |
| No cross-project disclosure of stored data | src/forge/project-access.ts gate on pages, macro and all Rovo handlers; test/project-access.test.ts |
| Pagination/cursor safety on sweeps and registry reads | src/forge/storage-adapter.ts paginateAll; test/pagination.test.ts |
| Decision updates audited per field with version snapshots | src/registry/service.ts; test/registry-updates.test.ts |
| Evidence graph, impact analysis, timeline | src/registry/graph.ts, impact.ts, timeline.ts; test/graph-impact-timeline.test.ts |
| Rovo analyst is structurally read-only with citations | manifest.yml (GET-only actions), src/rovo/actions.ts; test/rovo-actions.test.ts |
| Confluence macro frame cannot collapse to zero height | root Box xcss minHeight in all render states, src/frontend/macro.jsx (fixes the dev-site-observed 760x0 frame); **PENDING LIVE** retest |
| Confluence scoped to health display (final decision 2026-12-02) | docs/CROSS_PRODUCT_STORAGE.md, docs/POST_COMPETITION_BRIDGE_TEXT.md (archived bridge option); macro register UI paused with user-visible note |

## Storage-scoping honesty note

Earlier drafts claimed the Jira and Confluence installations share one
store. The official Forge storage reference documents storage as
partitioned per product installation, and the dev-site observation
(Confluence `stored=0` vs 2 decisions Jira-side) is CONSISTENT with that,
not independently proven by a cross-product write. All documents now use
the documented/consistent wording; the submission scopes the product as
Jira-primary with documented Confluence limitations and makes no
cross-product synchronization claim. See docs/CROSS_PRODUCT_STORAGE.md.

## Live-install verification (integrator run; live checks on one-atlas-mcjn.atlassian.net development, installs on decisiondna-dev1.atlassian.net - integrator-reported 2026-12-02)

Statuses as of the integrator's 2026-12-02 evening report are AWN-REPORTED
(his builder's claims) unless marked verified-by-us. RECONCILIATION DONE
(2026-12-02 evening): his 09cab34 bundle (sha256-verified) forked from our
f94bef0 and adds 4 reviewed Rovo code commits + 1 docs commit; merged into
mainline as 7433028. 165/165 tests verified by our own clean-env run at
7433028. Dev app 2.24.0 / prod 2.4.0 remain AWN-REPORTED (a bundle cannot
prove a deployment). His claimed later commits 028462a, 8993a30, 1c7b005
(docs-only) were NOT in the bundle and are unverified. SITE ANCHORING (integrator answer 2026-12-02, AWN-REPORTED until his
log/screenshot evidence is shared): ALL live results (R-REOPEN, PAY-4,
PAY-2 dismissal, the 7 Rovo action invocations, the log capture) are from
one-atlas-mcjn.atlassian.net development; decisiondna-dev1.atlassian.net
holds the dev+prod installs but had no live checks beyond the install-link
page. Earlier docs (both sides) wrongly named ahmedalsharqwi2.atlassian.net.

| Claim | Status |
| --- | --- |
| forge lint clean (CLI v16) | AWN-REPORTED clean on 09cab34; his own log capture shows `forge logs -e development` failed with "unknown option '-e'" on his CLI - flag/CLI-version issue to resolve |
| Deploy + install --upgrade at final head | Code head verified-by-us: 7433028 (contains 09cab34). Deployed versions dev 2.24.0 / prod 2.4.0 AWN-REPORTED; earlier prod 2.0.0 claim superseded |
| Hourly sweep observed firing (not assumed on schedule) | **PENDING** - no firings observed yet |
| Jira issue event -> signal -> review issue E2E | AWN-REPORTED on PAY: real reopen fired R-REOPEN, risk 0 -> 45, exactly one review issue PAY-4, dismissal on PAY-2; consistent with our own earlier verification at 88e798c; final-head re-run PENDING |
| Panel in team-managed project (PAY) | AWN-REPORTED rendering on final code; consistent with earlier verification at 88e798c-2.14.0 |
| Panel in company-managed project (DEM) | **OPEN ISSUE** - layout Fields search did not list the entry; not retested in this round |
| Macro frame height retest (editor + view mode) | **PENDING** - not done in this round |
| Two-account manager/non-manager workflow | **PENDING** - second account not yet created |
| Rovo agent answering on the site | PARTIAL. His FORGE_LOG_CAPTURE.txt (AWN-REPORTED, site header "one-atlas-mcjn") shows all 7 action functions invoked 2026-12-02 14:52-15:03Z: 5 ok first try, dd-risk-breakdown + dd-impacted-decisions failed once then succeeded on retry 3s later (cause unproven). His evening report claims Rovo chat usage (8/10 messages); his own doc edit in the same bundle claims Rovo "NOT RUN, needs paid plan" - CONTRADICTION, chat-UI proof requested. Function invocation does not prove the Rovo agent chat works. Mutation refusal, prompt-injection and store-affinity checks **PENDING** |
| Fresh judge-link install | **PENDING** - sharing link generated (AWN-REPORTED), fresh-site install blocked on trial site not appearing in the picker (retries 19:30 + 21:00); consent wording: only generic Atlassian dialog seen |
## Live-install verification (integrator run; live checks on one-atlas-mcjn.atlassian.net development, installs on decisiondna-dev1.atlassian.net - integrator-reported 2026-12-02)

Statuses are AWN-REPORTED (integrator's claims) unless marked
verified-by-us or evidenced. RECONCILIATION DONE: his 09cab34 bundle
(sha256-verified) forked from our f94bef0 and adds 4 reviewed Rovo code
commits; merged into mainline as 7433028; 165/165 verified by our own
clean-env run. His docs commits 028462a, 8993a30, 1c7b005 since received,
reviewed and merged. Dev app 2.24.0 / prod 2.4.0 remain AWN-REPORTED (a
bundle cannot prove a deployment). SITE ANCHORING (integrator answer,
AWN-REPORTED until his log/screenshot set is shared): ALL live results
are from one-atlas-mcjn.atlassian.net development;
decisiondna-dev1.atlassian.net holds the dev+prod installs with no live
checks beyond the install-link page. Earlier docs (both sides) wrongly
named ahmedalsharqwi2.atlassian.net.

| Claim | Status |
| --- | --- |
| Automated tests, tsc, forge lint | 165/165 + tsc 0 verified-by-us at 7433028 (docs/verification/). forge lint "No issues found" AWN-REPORTED on 09cab34 (his CLI rejected `forge logs -e`; use `--environment`) |
| Deploy + install --upgrade at final head | Code head verified-by-us: 7433028 (contains 09cab34). Deployed versions dev 2.24.0 / prod 2.4.0 AWN-REPORTED; earlier prod 2.0.0 claim superseded |
| Jira reopen event -> R-REOPEN signal -> risk | AWN-REPORTED verified live on PAY (14:52Z): risk 0 -> 45, review issue PAY-4 created; consistent with our own earlier verification at 88e798c |
| Manager Confirm, Dismiss | AWN-REPORTED: Confirm created one review issue (PAY-4); Dismiss on PAY-2 worked. Known limitation (integrator): after Dismiss the stored risk stays unchanged until the next signal write. Known limitation: no final-verdict / close-review UI |
| Hourly sweep observed firing | **PENDING** - not observed; not claimed |
| Panel in team-managed project (PAY) | AWN-REPORTED rendering on final code; consistent with earlier verification at 88e798c-2.14.0 |
| Panel in company-managed project (DEM) | **OPEN ISSUE** - not verified; not claimed |
| Macro frame height retest (editor + view mode) | **PENDING** - not verified live in this pass; not claimed |
| Two-account manager/non-manager workflow | **PENDING** - covered by automated tests; independent two-account live verification has not been performed |
| Rovo agent answering on the site | PARTIAL. All 7 action FUNCTIONS invoked once per his FORGE_LOG_CAPTURE.txt (2026-12-02 14:52-15:03Z; two first-try failures at 15:00:16Z succeeded on retry at 15:00:19Z, root cause inferred not proven; re-run deferred, Rovo credits limited). Rovo CHAT evidenced for the decision-details action by his screenshot (DecisionDNA Analyst answering "Decision Details: EO-2" in Ask Rovo with correct stored fields; his screenshot, attributed to one-atlas-mcjn per his log header). The screenshot also live-proves the new issue-key lookup (EO-2, not a uuid). Mutation refusal, prompt-injection, store-affinity checks **PENDING** |
| Fresh judge-link install | **PENDING** - distribution "sharing with anyone", official install link generated and install page loads (AWN-REPORTED); fresh-site install blocked on the site picker not listing the new site (retries 19:30 + 21:00); consent wording: only generic Atlassian dialog seen |
| Rovo live on a fresh site | **PENDING** - not verified |

## Demo evidence

Demo scenario and script: docs/DEMO_SCRIPT.md (13-step flow + second
independent scenario + recording gates G1-G5). Narration script and
subtitles: docs/VIDEO_NARRATION.md + docs/video/narration.srt (Charon
synthetic narration as authorized by the owner's directive; official rules
checked 2026-12-02 - no own-voice requirement, no synthetic-narration
prohibition; video <5:00, public YouTube, English). Screen recordings and
the competition video are produced from the dev site after the final
deploy (**PENDING LIVE**). No video is published without owner approval.
