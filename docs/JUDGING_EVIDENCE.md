# DecisionDNA judging evidence

Every competition claim maps to verifiable evidence. Items marked
**PENDING LIVE** require the integrator's deploy + verification run on the
dev site; nothing below claims an unverified result.

Current verified head: **a66f9f7** (2026-12-02). Test count: **162/162**
(the earlier 159 and 114 figures were intermediate counts, reconciled in
docs/COMPLETION_MATRIX.md).

## Automated verification (run locally, reproducible)

| Claim | Evidence |
| --- | --- |
| 162 unit tests pass at a66f9f7 | `npm test` output: docs/verification/test-output-a66f9f7.txt |
| TypeScript strict build clean at a66f9f7 | docs/verification/tsc-output-a66f9f7.txt |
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

## Live-install verification (integrator run, dev site ahmedalsharqwi2.atlassian.net)

Statuses as of the integrator's 2026-12-02 evening report are AWN-REPORTED
(his builder's claims, not yet backed by shared evidence) and are NOT
adopted as verified. Open reconciliation: the deployed commit is claimed
as 09cab34, which is not in our chain (docs bundles unapplied); he
reports 165/165 tests vs our 162/162; dev app 2.24.0, prod 2.4.0 vs an
earlier prod 2.0.0 claim. Numbers here stay at our verified baseline
until the 09cab34 diff lands.

| Claim | Status |
| --- | --- |
| forge lint clean (CLI v16) | AWN-REPORTED clean on his tree (09cab34); not yet on a verified shared head |
| Deploy + install --upgrade at final head | AWN-REPORTED dev 2.24.0 / prod 2.4.0 on 09cab34; head reconciliation PENDING |
| Hourly sweep observed firing (not assumed on schedule) | **PENDING** - no firings observed yet |
| Jira issue event -> signal -> review issue E2E | AWN-REPORTED on PAY: real reopen fired R-REOPEN, risk 0 -> 45, exactly one review issue PAY-4, dismissal on PAY-2; consistent with our own earlier verification at 88e798c; final-head re-run PENDING |
| Panel in team-managed project (PAY) | AWN-REPORTED rendering on final code; consistent with earlier verification at 88e798c-2.14.0 |
| Panel in company-managed project (DEM) | **OPEN ISSUE** - layout Fields search did not list the entry; not retested in this round |
| Macro frame height retest (editor + view mode) | **PENDING** - not done in this round |
| Two-account manager/non-manager workflow | **PENDING** - second account not yet created |
| Rovo agent answering on the site | AWN-REPORTED: all 7 actions invoked once, cited answers after a retry (two first-try failures, cause unproven; 8/10 messages used); mutation refusal, prompt-injection and store-affinity checks **PENDING** |
| Fresh judge-link install | **PENDING** - sharing link generated (AWN-REPORTED), fresh-site install blocked on trial site not appearing in the picker (retries 19:30 + 21:00); consent wording: only generic Atlassian dialog seen |

## Demo evidence

Demo scenario and script: docs/DEMO_SCRIPT.md (13-step flow + second
independent scenario + recording gates G1-G5). Narration script and
subtitles: docs/VIDEO_NARRATION.md + docs/video/narration.srt (Charon
synthetic narration as authorized by the owner's directive; official rules
checked 2026-12-02 - no own-voice requirement, no synthetic-narration
prohibition; video <5:00, public YouTube, English). Screen recordings and
the competition video are produced from the dev site after the final
deploy (**PENDING LIVE**). No video is published without owner approval.
