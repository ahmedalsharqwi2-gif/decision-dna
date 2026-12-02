# DecisionDNA judging evidence

Every competition claim maps to verifiable evidence. Items marked
**PENDING LIVE** require the integrator's deploy + verification run on the
dev site; nothing below claims an unverified result.

## Automated verification (run locally, reproducible)

| Claim | Evidence |
| --- | --- |
| 158 unit tests pass | `npm test` output (docs/verification/test-output-final.txt, captured at final head) |
| TypeScript strict build clean | `npm run build` (tsc) |
| Manifest valid incl. rovo modules | Local validation against @forge/manifest 13.9.1; final gate `forge lint` **PENDING LIVE** |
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

## Live-install verification (integrator run)

| Claim | Status |
| --- | --- |
| forge lint clean (CLI v16) | **PENDING LIVE** |
| Deploy + install --upgrade on dev site | **PENDING LIVE** |
| Hourly sweep observed firing (not assumed on schedule) | **PENDING LIVE** - record actual observed interval |
| Jira issue event -> signal -> review issue E2E | Partially verified at earlier head (88e798c: panel renders, R-REOPEN fired from a real reopen, no duplicate on replay); re-run at final head **PENDING LIVE** |
| Two-account manager/non-manager workflow | **PENDING LIVE** - needs second authorized test account |
| Rovo agent answering on the site | **PENDING LIVE** - subject to Rovo activation + ROVO-1239 caveat |
| Fresh judge-link install | **PENDING LIVE** |

## Demo evidence

Demo scenario and script: docs/DEMO_SCRIPT.md. Screen recordings and the
competition video are produced from the dev site after the final deploy
(**PENDING LIVE**).
