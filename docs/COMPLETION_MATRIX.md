# DecisionDNA: completion matrix (single authoritative current state)

Source commit: see `git log -1` of the audit package ZIP (SHA recorded in SHA256SUMS). Production app version: 2.13.0 (development 2.41.0, deployed 2026-12-07 ~15:40 Cairo, code commit e3ba2ef; 2.12.0 at ~15:19 carried the cross-project binding fix 45957d0); earlier live checks on 2026-12-07 ran on 2.11.0, older rows name their own version. Automated tests: 202 of 202 pass (docs/verification/test-output-202-e3ba2ef.txt), `tsc` clean, `forge lint` clean. The Devpost entry is live (submitted 2026-12-06) and stays editable until the deadline. Older per-requirement history: `docs/archive/COMPLETION_MATRIX_HISTORY.md` (historical, not authoritative).

Status words: **Live-verified** = observed on a real Atlassian install with a screenshot or log in the evidence index. **Tested** = covered by automated tests only. **Not verified** = not done.

| Area | Status | Evidence / limit |
|---|---|---|
| Decision registry (register, update, supersede, audit) | Live-verified (register, Jira panel and Confluence-side form); update/supersede Tested | Jira registry is primary. Confluence macro form writes to a separate Confluence-side registry. |
| Drift detection (R-REOPEN confirmed, R-PAGE-EDIT potential) | Live-verified (reopen on judge-test; page edit on dev1 Confluence) | R-PAGE-EDIT gives "flagged" only. |
| Explainable risk and bands | Live-verified in panel; calculation Tested | Fixture: `docs/fixtures/risk-calculation-fixture.json` (synthetic). |
| Risk recompute after Dismiss / resolve / close | Tested (6 regression tests incl. the PAY-2 stale-risk case); final-review path Live-verified (risk 45 violated to risk 0 clear on prod 2.9.0) | Plain Dismiss with a typed reason: live capture on the backup site one-atlas-mcjn, 2026-12-03 (PAY-3 signal risk 35 to risk 0, closed; stills used in video scene 9; environment not recorded). Amend/supersede not run live. |
| Human approval (request, confirm, Jira review issue) | Live-verified (KAN-4 created by the app) | Self-approval is blocked by design when another authorized reviewer exists (unit-tested; a live two-account capture exists on the DEVELOPMENT environment only, dev1, 2026-12-07, via a temporary uncommitted manager seed, docs/verification/dev-two-person-confirm-2026-12-07/; none on production); sole reviewer may act and the audit entry says so. |
| Final review (uphold / amend / supersede) | Live-verified (uphold on prod) and Tested | Needs reason and authorized reviewer, once only. Amend and supersede Tested only. |
| Audit hash chain | Tested (`verifyChain` in regression tests) | A dedicated live chain-verification view is not part of the app UI. |
| Evidence graph, impact map, timeline | Graph Live-verified (Jira global page, prod 2.9.0, 2026-12-03: signal/decision/assumption nodes, critical edges, filters, list-view toggle); impact map and timeline Tested | Registry, Overview and Review queue views also Live-verified on the Jira global page the same day; the Confluence global page renders its honest empty state (separate store). |
| Rovo agent (7 read-only actions, citations, refusal) | Live-verified for the answers captured in the evidence index | Credits are nearly used up; no further live runs planned. First-attempt failures at 15:00:16Z: root cause **inferred, not proven**. |
| Authorization (resolvers, Rovo) | Tested; server-side project access gate, manager checks | Permission isolation is covered by automated tests (non-manager write rejection, single-issue creation, project-access gate). Live on production 2.11.0 (2026-12-07, docs/verification/production-guest-2026-12-07/): a second account with access to the KAN space only saw KAN decisions only and was denied PAY. Earlier dev-environment run: docs/verification/isolation-2026-12-07/. |
| Per-installation storage separation | Documented; re-observed on prod 2.9.0 (2026-12-03: Confluence overview "0 decision(s) in storage" while Jira shows 2, same site, same account) | `docs/CROSS_PRODUCT_STORAGE.md`. No shared cross-product registry is claimed. |
| Jira-only and Jira+Confluence install via official link | Live-verified for the Jira-only link on judge-test and Jira+Confluence on dev1 | Install picker lists only sites that have every product in the link. |
| Project selection and synthetic data | Live-verified | Demo seeds only after the user picks a project; per-project lock prevents duplicates. Unsupported project types are not covered. |
| Hourly scheduled sweep | Live-verified (console invocation metrics 2026-12-03: hourly cadence across all 3 production installations, 24h continuous incl. overnight; 96 invocations, 93.6% success) | 3 transient overnight sweep errors (one per installation, ~03:30-05:00 UTC); stack traces not yet retrieved, cause not established. |
| Dependency audit | Assessed | `docs/DEPENDENCY_AUDIT_ASSESSMENT.md`. 38 findings (2 critical, dev-only CLI tree); production tree 11. Upgrade of `@forge/api` to 8.5.1 applied; no `--force` fixes. |
| Competition compliance | Rules checked 2026-12-02 | Video under 5 minutes, public YouTube, English; Best Agents needs the `rovo:agent` module. No licensing block, no Marketplace listing. |
| Demo video | Final dense cut 2026-12-06 (3:07.9, 12 scenes, screenshot time-lapse, disclosed, ffprobe 187.87 s), public at https://youtu.be/M1mXX2XXtuo | Footage is screenshots, not continuous recording. |
| Devpost submission | Live | Public entry on Devpost (submitted 2026-12-06); remains editable until the deadline. |

## Known limitations
- Second-account run (production 2.11.0, 2026-12-07) used a site user with space-level access, not a paid-plan Guest, and made no write attempt as the read-only account. Confirm needs a second manager account and was not exercised; The Confluence macro was re-run on 2.11.0; Rovo chat could not be (no Rovo chat entry on the free test site), so Rovo evidence is the 2026-12-02 action invocations.
- The Confluence registry is separate from the Jira registry.
- A standalone audit-chain verification screen does not exist.
- Amend/supersede were not exercised live. Plain Dismiss: one live capture on the backup site (see the risk-recompute row).
