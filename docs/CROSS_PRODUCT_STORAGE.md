# Cross-product storage: the problem and the bridge plan

STATUS (DECIDED 2026-12-02, project owner): the scoped-down variant is FINAL for
the competition submission. No webtrigger bridge, no manifest or consent
changes. Confluence modules are health display only, macro registration
stays paused in the UI, and no document claims a shared cross-product
registry. This file plus docs/POST_COMPETITION_BRIDGE_TEXT.md are kept as
the archived post-competition option; nothing here is to be built for the
submission.

## Documented fact (verified 2026-12-02)

Official Forge storage reference
(developer.atlassian.com/platform/forge/storage-reference/entities/,
"Partitioning"):

> Data stored by your Forge app for one Atlassian app is not accessible
> from other Atlassian apps. For example, data stored in Jira is not
> accessible from Confluence or vice versa.

So per the documentation this app has TWO separate stores on a site: one
for the Jira installation, one for the Confluence installation. Observed
on the dev site (app 2.14.0): `getGlobalOverview` on the Confluence
global page logs `stored=0` while Jira shows 2 decisions. That
observation is CONSISTENT WITH Forge's documented per-installation
storage; it is not proof by itself (no cross-product write test was
possible: the macro frame failed to render before the write could be
attempted). Our earlier "same store" statement was wrong; this file
supersedes it.

`read:jira-work` does NOT bridge this: requestJira reaches Jira's REST
API, not the app installation's own storage.

## Impact per module

| Module | Store it sees today | Consequence |
| --- | --- | --- |
| Jira triggers, sweep, panel, project/global pages | Jira store | Correct: registry is Jira-primary |
| Confluence page-event trigger (R-PAGE-EDIT) | Confluence store | Sees no Jira-registered decisions; rule never fires for them |
| Confluence global page | Confluence store | Empty overview |
| Confluence macro | Confluence store | Shows nothing; registrations land in the WRONG store (invisible to the drift engine) |
| Rovo actions | UNVERIFIED which installation's store they run against - must be tested when Rovo is enabled |

## Proposal: Jira-primary registry + web-trigger bridge (Option A)

The standard interim pattern for cross-product Forge apps (Atlassian
community answer by Midori on the "share storage across Jira and
Confluence" thread; an Atlassian RFC for a native solution is pending):

1. All registry data stays in the Jira installation's store (single
   source of truth, no sync, no divergence).
2. Add a `webtrigger` module served by the JIRA side of the app exposing
   the small read/write surface the Confluence modules need:
   - GET overview/registry/graph/impact/timeline (the pages-resolver read set)
   - GET macro data for a pageId
   - POST register-decision-from-page
   - POST page-event evaluation (so R-PAGE-EDIT runs against the real registry)
3. Confluence-side resolvers/triggers become thin proxies that call the
   web trigger and shape the response. The per-user project-access gate
   (src/forge/project-access.ts) is applied Jira-side using the CALLING
   user's accountId, passed as a parameter and re-verified there - the
   bridge never widens access.
4. Caller authentication: the web trigger URL is unguessable but must not
   be treated as the only defense; requests carry the user's accountId and
   the Jira side re-checks project access as that user before answering.
   No admin-only data crosses.

## Manifest changes the bridge WILL need (flagged in advance)

- New `webtrigger` module (Jira side).
- `permissions.external.fetch.backend` entry for the app's own web
  trigger URL (Confluence side calls it via fetch). OAuth scopes stay
  exactly the 7 we have; `external.fetch` is a separate permission
  section, not a scope. This changes the consent screen's wording
  ("send data out of Atlassian" to our own app's URL) - the project owner must see
  this before we build it.
- Alternative to external.fetch: none within Forge for same-app
  cross-installation calls today.

## Option B (rejected)

Two independent per-product registries. No sync conflicts, but the
products would tell different stories about the same decision, the drift
engine could not connect a Confluence page edit to a Jira-registered
decision, and the audit chain would fork by product. Violates the
product's core promise.

## Immediate containment (before the bridge lands)

- The Confluence macro's "register" button must not silently write into
  the Confluence store: disable it with a visible note until the bridge
  ships (done in the same change as this doc).
- Rovo action store behavior: verify on enablement; if Rovo reads a
  third, empty store, its actions route through the same bridge.

## Submission wording

Until the bridge is verified on the dev site, no document or video may
claim a shared cross-product registry. The honest claim: "Jira-primary
registry; Confluence surface connected through the app's own bridge"
(once verified).

## Update 2026-12-02: Confluence macro registration re-enabled (Confluence-side registry)
The macro's "Register this page as a decision source" form is active again, labelled in the UI as a Confluence-side registry. Decisions registered there live in the Confluence install's own store and are tracked through Confluence page events. They are separate from decisions registered in Jira. The server checks that the caller can browse the chosen Jira project (live: an unbrowsable key was refused with "Access denied").

Live result (decisiondna-dev1, dev build 2.28.0, same code as prod 2.7.0): register on a test page showed "1 decision(s), clear, risk 0". After an ordinary page edit the decision showed "flagged" (potential drift), risk 0. An ordinary page edit is never classified as confirmed drift.
Not verified live: the production macro (identical code, not inserted on a page), a separate evidence-link UI in Confluence (none exists), the evidence-graph tab.
