# Version B (bridge) - text deltas, ARCHIVED post-competition option
# DECIDED 2026-12-02 (project owner): Version A is final for the submission.
# This file is archive only - nothing here ships for the competition.
# Base: 678b6fe + the Version A docs commit. Apply INSTEAD of Version A's
# scoped-down Confluence wording where the two conflict.
# Every claim below is [not verified] until the bridge is built and verified
# on the dev site; do not ship any of it before that.

## docs/DEVPOST_DESCRIPTION.md - Confluence bullet (replaces Version A text)

- **Confluence integration.** A native "DecisionDNA Decision Health" macro
  that shows the health of decisions sourced from a page and registers new
  ones without leaving the editor, plus a global page. Forge storage is
  scoped per product installation (verified against the official storage
  reference), so the Confluence surface reads and writes the Jira-primary
  registry through the app's own web-trigger bridge
  (docs/CROSS_PRODUCT_STORAGE.md); there is a single registry, kept
  Jira-side. [not verified - bridge pending build + dev-site verification]

## docs/DEVPOST_DESCRIPTION.md - "Register anywhere" bullet (restored, bridge wording)

- **Register anywhere.** From the Jira issue panel, the pages SPA, or the
  Confluence macro - every registration lands in the single Jira-primary
  registry and is audited with the linked source as evidence. [not
  verified - Confluence path pending bridge]

## docs/DEVPOST_DESCRIPTION.md - "How we built it" line must change if bridge ships

Current (true today): "Zero external servers, zero egress permissions,
7 OAuth scopes".
Bridge version (must be used verbatim if the bridge ships, because the
consent screen changes): "Zero external servers; one external.fetch.backend
entry pointing at the app's own Jira-side web-trigger URL (the consent
screen shows 'send data out of Atlassian' for that URL); 7 OAuth scopes,
no broad admin scopes." [not verified]

## README.md - Confluence scope paragraph (replaces Version A paragraph)

Confluence integration: the macro and global page read and register against
the single Jira-primary registry through the app's web-trigger bridge
(docs/CROSS_PRODUCT_STORAGE.md). [not verified - bridge pending]

## docs/COMPLETION_MATRIX.md - section 9 row (bridge version)

> | 9. Confluence | Done: confluence:globalPage + native macro (health
> display + page-sourced registration, project-access gated) via
> Jira-primary web-trigger bridge | [not yet verified - live check pending]

## docs/CROSS_PRODUCT_STORAGE.md - status header (bridge version)

STATUS: TEMPLATE ONLY. The bridge is not built and not approved. Fill in only after owner approval, build and live verification: commit <hash>;
verified on dev site <date> (macro registration from Confluence visible in
Jira registry; page-edit trigger fired for Jira-registered decision).
Until those blanks are filled, every claim above stays [not verified].

## Macro re-enable (code, not docs)

src/frontend/macro.jsx: restore the RegisterForm (the pre-containment form
is still in the file, commented as kept for the bridge version) and point
its invoke at the bridge proxy resolver instead of the direct registry
write. Requires the webtrigger module + external.fetch.backend manifest
change - to be flagged on that bundle.
