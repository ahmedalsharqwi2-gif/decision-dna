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

| Claim | Status |
| --- | --- |
| forge lint clean (CLI v16) | **PENDING LIVE** |
| Deploy + install --upgrade at a66f9f7 | **PENDING LIVE** (production deploy of an earlier head done as app 2.0.0) |
| Hourly sweep observed firing (not assumed on schedule) | **PENDING LIVE** - record actual observed interval |
| Jira issue event -> signal -> review issue E2E | Partially verified at earlier head (88e798c: panel renders, R-REOPEN fired from a real reopen, no duplicate on replay); re-run at final head **PENDING LIVE** |
| Panel in team-managed project (PAY) | Verified at 88e798c-2.14.0 line; re-confirm at a66f9f7 **PENDING LIVE** |
| Panel in company-managed project (DEM) | **OPEN ISSUE** - layout Fields search did not list the entry; cause under investigation |
| Macro frame height retest (editor + view mode) | **PENDING LIVE** after the a66f9f7 minHeight fix |
| Two-account manager/non-manager workflow | **PENDING LIVE** - second test account approved 2026-12-02 15:53 |
| Rovo agent answering on the site | **PENDING LIVE** - approved by Ahmed 2026-12-02 16:05 Cairo on the integrator channel, free only, NOT RUN. Atlassian docs say Rovo needs a paid plan and a non-gmail org domain, so live Rovo is not enabled; the Rovo actions are covered by unit tests with synthetic content only |
| Fresh judge-link install | **PENDING LIVE** - production deploy + sharing link approved 2026-12-02 15:53 |

## Demo evidence

Demo scenario and script: docs/DEMO_SCRIPT.md (13-step flow + second
independent scenario + recording gates G1-G5). Narration script and
subtitles: docs/VIDEO_NARRATION.md + docs/video/narration.srt (Charon
synthetic narration as authorized by the owner's directive; official rules
checked 2026-12-02 - no own-voice requirement, no synthetic-narration
prohibition; video <5:00, public YouTube, English). Screen recordings and
the competition video are produced from the dev site after the final
deploy (**PENDING LIVE**). No video is published without owner approval.
