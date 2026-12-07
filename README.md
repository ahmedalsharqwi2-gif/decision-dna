# DecisionDNA

Decision-drift detection for Jira and Confluence, built on Atlassian Forge for
Codegeist 2026. Records decisions as first-class versioned records, watches the
structured facts they depend on with nine deterministic drift rules, scores
risk with an explainable six-factor model, routes confirmed drift through a
manager approval workflow backed by an append-only, hash-chained audit trail, and answers
questions through a strictly read-only Rovo analyst agent.

**Docs:** [architecture](docs/ARCHITECTURE.md) ·
[drift rules](docs/DRIFT_RULES.md) · [risk model](docs/RISK_MODEL.md) ·
[data model](docs/DATA_MODEL.md) · [security & privacy](docs/SECURITY_PRIVACY.md) ·
[manifest](docs/MANIFEST.md) · [installation](docs/INSTALLATION.md) ·
[judging evidence](docs/JUDGING_EVIDENCE.md) ·
[completion matrix](docs/COMPLETION_MATRIX.md)

Decision-drift detection for Jira and Confluence, built on Atlassian Forge for
Codegeist 2026. Tier 1 delivers the deterministic core: the storage schema, the
drift rule engine, the audit hash chain, the risk model, and the dependency
graph, all unit-tested locally with no Forge dev site required. Tier 2 adds the
manager-approval workflow and the Jira issue panel.

## Setup (Forge)

```sh
npm ci && npm run build && npm test     # 202 tests
npm i -g @forge/cli && forge login
forge register                           # first time only; keeps your own app id in manifest.yml
forge lint && forge deploy
forge install --site <your-site>.atlassian.net --product jira
forge install --site <your-site>.atlassian.net --product confluence
```

Confluence scope in this release: the macro and global page are health
DISPLAY only. Forge storage is documented as scoped per product
installation (official storage reference, "Partitioning") and observed
behavior is consistent with that, so decisions are registered and
managed in Jira. A Jira-primary web-trigger bridge is designed and
archived as a post-competition option (docs/CROSS_PRODUCT_STORAGE.md +
docs/POST_COMPETITION_BRIDGE_TEXT.md) and is intentionally not shipped in
this submission (final scope decision, 2026-12-02). The macro's register
form creates decisions in a separate Confluence-side registry (labelled as such);
it does not write to the Jira registry. No shared cross-product registry is claimed.


## If the DecisionDNA panel does not appear in a project

The work-item layout is configured per space (project) and per work type,
so a new space can hide the app's panel even when it shows elsewhere. You
must be a Jira or space admin to change it
(source: https://support.atlassian.com/jira-cloud-administration/docs/configure-issue-layout/):

1. Open any work item in that space, select Configure (gear) in the
   sidebar, then Work item view; or go to the space sidebar ->
   More actions (...) -> Space settings -> Work items -> Layout ->
   Edit work item layout.
2. Entries in the hidden "Fields" section do not appear on the work item.
   Use the search bar there to find the DecisionDNA entry and drag it into
   the "Context fields" section (above the "hide when empty" line to keep
   it in the Details group).
3. Select Save changes and reload the work item.

Repeat per work type if the space uses separate layouts. The sidebar glance
("DecisionDNA") is always registered by the app itself; only its position
in the layout is space-managed.

Verified on the dev site: the panel renders in PAY, which is TEAM-managed
(next-gen). In DEM, which is company-managed (classic), the layout's
Fields search did not list the DecisionDNA entry, so the drag-in step
could not be performed there; the panel is so far verified on team-managed
spaces only. docs/JUDGING_EVIDENCE.md records a 2026-12-03 run on DEM (company-managed) where the panel rendered, but its
screenshot is not stored in this repository and it was not re-run on 2026-12-07, so treat company-managed support as reported, not independently proven. To tell the space types apart:
select More actions (...) next to the space name in the sidebar - the
space details at the bottom say team-managed or company-managed
(source: https://support.atlassian.com/jira-software-cloud/docs/customize-an-issues-fields-in-team-managed-projects/).
Team-managed spaces manage fields per work type under Space settings ->
Fields (Description fields = main area, Context fields = right side).

License: MIT (see LICENSE). No secrets are stored in this repository.

## Tier 2 additions

| Area | Path | Status |
| --- | --- | --- |
| Reviewer authorization (per-project managers; configured fallback reviewers only) | `src/approval/authz.ts` | unit-tested |
| Approval workflow (request / confirm / dismiss / update-assumptions / close) | `src/approval/service.ts` | unit-tested |
| Jira review-issue payload builder (pure) | `src/approval/issue-creator.ts` | unit-tested |
| Jira review-issue creation asApp | `src/approval/issue-creator.ts` | integration-pending |
| Issue-panel view-model (pure) | `src/panels/model.ts` | unit-tested |
| Issue-panel data resolver over EntityStore | `src/panels/resolver.ts` | unit-tested |
| Forge resolver glue (@forge/resolver) | `src/forge/panel-resolver.ts` | integration-pending |
| Register-decision input parsing (pure) | `src/capture/register-input.ts` | unit-tested |
| Project decisions read view (pure) | `src/panels/project-view.ts` | unit-tested |
| Demo seed (SYNTHETIC-labelled, idempotent) | `src/demo/seed.ts` | unit-tested |
| Drift config loader (KVS, installer default merged) | `src/forge/config-loader.ts` | integration-pending |
| Installer-capture precedence (pure) | `src/install/fallback.ts` | unit-tested |
| Installer capture at first run (KVS) | `src/forge/installer.ts` | integration-pending |
| Issue panel UI (UI Kit, plain JSX) | `src/frontend/panel.jsx` | integration-pending |

Hard rules enforced by the Tier 2 tests: only a listed per-project manager can
confirm, dismiss, or update assumptions; a Jira review issue is created ONLY
after manager confirm, always asApp; dismissal requires a recorded reason;
confirm on a non-awaiting review cannot create a second issue; every workflow
step lands in the hash-chained audit log, which still verifies.

Fallback design (behavior change, post-lint): projects with NO configured
managers route approvals to `config.fallbackReviewerIds`. Precedence: an
explicitly configured fallback list always wins; otherwise the installing
user, captured at first run and stored in app config, is the default fallback
reviewer (`src/install/fallback.ts`, unit-tested). The earlier design listed
site admins live via GET /rest/api/3/group/member, but that endpoint requires
the broad manage:jira-configuration scope, which this app deliberately does
not request. If a project has no managers and no fallback reviewer can be
resolved, approval requests are refused with a clear error instead of being
silently misrouted.

## Lint-fix notes (post-register)

- Manifest is based on the registered app copy (app id kept).
- Every named storage index now declares the required `range` attribute
  (Forge requires `name` + `range`; `partition` is optional).
- `ignoreSelf` removed from the Confluence trigger (Jira-only filter); the
  page handler already skips `selfGenerated` events, verified against the
  current Confluence event payload reference.
- Function `handler` values are relative to `src/` (e.g.
  `forge/handlers.issueEvents` resolves `src/forge/handlers.ts`). The linter
  always prepends `src/` to the file part.
- The panel UI is plain JSX because the installed @forge/react v12 types do
  not typecheck standalone (its codegen references internal Atlaskit builds);
  the UI is integration-pending anyway and carries no business logic.

Verified locally with the CLI's own validator package
(`@forge/manifest.validate(false, 'manifest.yml')`, 0 errors); `forge lint`
itself requires the app's Forge login; rerun it after pulling these changes.

## What is in this chunk

| Area | Path | Status |
| --- | --- | --- |
| Domain types, storage keys, config | `src/domain/` | unit-tested |
| Entity-store abstraction + in-memory implementation | `src/storage/` | unit-tested |
| SHA-256 audit hash chain (append, verify, tamper/gap/reorder detection) | `src/audit/` | unit-tested |
| Drift rules (the brief's 7 confirmed rules + 2 extra potential-only rules) | `src/drift/rules.ts` | unit-tested |
| Drift engine (confirmed vs potential classes, idempotency fingerprints) | `src/drift/engine.ts` | unit-tested |
| Risk model (6 weighted factors, explained contributions, capped at 100) | `src/risk/` | unit-tested |
| Dependency graph (cycle detection, downstream traversal) | `src/registry/dependencies.ts` | unit-tested |
| Registry service (create/link/update, audit-before-mutation) | `src/registry/service.ts` | unit-tested |
| Signal writer (idempotent persistence via fingerprint + FAIL_IF_EXISTS) | `src/registry/signal-writer.ts` | unit-tested |
| Rate-limit backoff (429/5xx with jitter) | `src/forge/retry.ts` | unit-tested |
| Forge payload normalizers (Jira issue/version, Confluence page events) | `src/forge/payloads.ts` | integration-pending |
| KVS entity-store adapter | `src/forge/storage-adapter.ts` | integration-pending |
| Trigger/scheduled handlers | `src/forge/handlers.ts` | integration-pending |
| Forge manifest (5 storage entities, triggers, 7 scopes) | `manifest.yml` | integration-pending |

"Unit-tested" means covered by the 202 tests in `test/` (see
`docs/verification/test-output-202-e3ba2ef.txt` for the exact run). "Integration-pending" means the code
compiles and is reviewed against the current Forge docs, but needs a dev site
(`forge deploy` / `forge install`) to be exercised for real. This label is a
historical build-stage tag. The app is now deployed (production 2.13.0,
development 2.41.0, 2026-12-07) and what was verified live is listed in
`docs/JUDGING_EVIDENCE.md` and `docs/COMPLETION_MATRIX.md`, which are the
current record. Where they differ from a tag here, they win.

## Hard guarantees the tests enforce

- Confirmed violations come only from structured event fields. Free text,
  including hostile instruction-style comment text, can only ever produce a
  potential-review item, never a violation (see the injection test in
  `test/rules.test.ts`).
- The app never silently approves or resolves anything; manager approval is a
  separate, later workflow step (Tier 2).
- Signal writes are idempotent: replaying the same Forge event cannot create
  duplicate drift signals.
- Every mutation is preceded by an audit entry in a SHA-256 hash chain, and
  tampering, gaps, and reordering are detectable by the chain check (verified by unit tests; the app has no screen that runs the check; not tamper-proof).
- Storage keys and attributes respect the Custom Entity Store constraints
  (key regex, no empty strings), so the schema is deploy-safe.

## Build and test

```sh
npm ci
npm run build   # tsc, strict mode
npm test        # build + node --test, 202 tests
```

Node 22+ required (developed on v22.23.5). No secrets anywhere; all runtime
credentials are Forge-managed.

## Schema deltas vs proposal v2 (additive, pre-first-deploy)

Three additive changes were made while implementing, before the schema freezes
at first deploy (Custom Entity Store entities/indexes cannot be deleted after
deploy):

1. `evidence.projectKey` attribute added so Jira/Confluence events can be
   routed to the decisions of the right project without scanning every
   project.
2. `decision` entity gained a simple index on `sourcePageId` (4 indexes total,
   within the 7-index platform limit) for the page-edit rule.
3. `DriftConfig.watchedProjects` added so the app only reacts to projects the
   team opted in.
