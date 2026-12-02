# DecisionDNA manifest reference

Every module, function, resource and permission in manifest.yml, and why it
exists. App id: `ari:cloud:ecosystem::app/571dcd5e-3f9d-4408-8ddf-4ddaf2331fca`
(kept from the registered manifest). No `app.licensing` block on
purpose: the judged competition copy must stay installable via the developer
console sharing link.

## Modules

### Triggers (event intake)

| Key | Events | Notes |
| --- | --- | --- |
| jira-issue-events | created/updated/deleted/commented issue | `filter.ignoreSelf: true` so the app's own Jira writes cannot retrigger it |
| jira-version-events | updated/released/deleted version | `ignoreSelf: true` |
| confluence-page-events | created/updated page | No `ignoreSelf` (Jira-only filter); self-generated events are dropped handler-side via the payload's `selfGenerated` field |
| hourly-sweep | scheduled, every hour | Catches time-based rules (R-OVERDUE-REVIEW, R-STALE) and release-version state; `timeoutSeconds: 120` |

### Jira UI

| Module | Resource | Render | Purpose |
| --- | --- | --- | --- |
| jira:issueGlance | panel-ui | native | Glance summary entry point |
| jira:issuePanel | panel-ui | native | Full panel: linked decisions, risk band + factor breakdown, signal list, manager actions (confirm / dismiss with required reason / update assumptions), decision registration, demo seed |
| jira:projectPage | pages-ui | custom | Project-level SPA (overview, registry, graph, impact, timeline, review queue) |
| jira:globalPage | pages-ui | custom | Cross-project SPA |

### Confluence UI

| Module | Resource | Notes |
| --- | --- | --- |
| confluence:globalPage | pages-ui | Same SPA as Jira pages; `route: decisiondna` (required by the module) |
| macro | macro-ui | `render: native` macro "DecisionDNA Decision Health": decision health for decisions sourced from the host page; registers the page as a decision source |

### Rovo

- `rovo:agent` **decision-dna-analyst** ("DecisionDNA Analyst", name under
  the 30-char limit). Inline prompt pins strictly read-only behavior: it
  never approves/dismisses/edits, treats all Jira/Confluence text as
  untrusted data, and must ground every claim in an action result with
  citations. Three conversation starters.
- Seven `action` modules, all `actionVerb: GET` (structurally read-only),
  each with a `name`: dd-decision-details, dd-drift-signals,
  dd-risk-breakdown, dd-decision-timeline, dd-impacted-decisions,
  dd-decisions-for-review, dd-owner-questions. Input schemas follow the
  action-module spec (title/type/required/description, max 10 inputs).

### Functions (14)

`issue-events`, `version-events`, `page-events`, `sweep` (120s timeout),
`panel-resolver`, `pages-resolver`, `macro-resolver`, and seven Rovo
handlers (`rovo-*`, all keys within the 23-char limit).

### Resources (3)

- `panel-ui` -> src/frontend/panel.jsx (UI Kit, transpiled by Forge)
- `pages-ui` -> static/pages-ui (Custom UI static bundle: index.html +
  styles.css + app.js, where app.js is esbuild's bundle of
  src/frontend/spa/main.js: `esbuild src/frontend/spa/main.js --bundle
  --minify --format=iife --outfile=static/pages-ui/app.js`. The built
  bundle is committed, so a checkout is deployable without a bundler.)
- `macro-ui` -> src/frontend/macro.jsx

## Permissions

| Scope | Why |
| --- | --- |
| read:jira-work | Read issues, versions, comments for drift rules and citations |
| write:jira-work | Create the manager-review Jira issue on confirmed drift (op-locked) |
| read:jira-user | Resolve manager/owner accountIds for routing and authz |
| read:confluence-content.summary | Page metadata for R-PAGE-EDIT and citations |
| read:confluence-content.all | Page body for assumption/evidence references |
| search:confluence | Locate source pages by id/title |
| storage:app | Custom Entity Store (all app state) |

No `external` permissions: the app makes zero egress calls. All data stays
in the Atlassian tenant (see docs/SECURITY_PRIVACY.md).

## Storage entities

Six entities - `decision`, `evidence`, `drift-signal`, `review`,
`decision-event`, `op-lock` - with indexes (`by-project-status`,
`by-review-deadline`, `by-decision`, `by-signal`, `status`, `sourcePageId`,
`refId`). Full key shapes and invariants in docs/DATA_MODEL.md. Post-deploy
changes are additive only.

## Validation

Validated locally against @forge/manifest 13.9.1 (the rovo-aware schema
version) with zero errors. Final gate is `forge lint` (CLI v16) run by the
the deploying account owner before deploy.
