# DecisionDNA security review (pre-submission)

Scope: the Forge app at head 7433028 (later commits are documentation-only).
Live verification site: one-atlas-mcjn.atlassian.net (development);
installs also on decisiondna-dev1.atlassian.net.
Status tags: [unit-tested] = covered by the 202-test local suite;
[not yet verified] = built and unit-tested; live verification outstanding.
Companion doc: docs/SECURITY_PRIVACY.md (data residency, storage,
authorization details).

## Threat model and mitigations

### T1. Cross-project data disclosure

Threat: a user of project A reads stored decisions/signals belonging to a
restricted project B through the pages, the macro, or a Rovo answer.

Mitigation: every resolver that returns stored data passes through the
per-user project-access gate (src/forge/project-access.ts), which checks
Jira browse permission AS THE CALLING USER, fail-closed. Applied to the
pages SPA, the macro, and all seven Rovo action handlers.
[unit-tested: test/project-access.test.ts] [not yet verified: two-account
matrix incl. Project A user vs private Project B records, restricted
issues, restricted Confluence content, and stored-summary bypass attempts]

Known boundary: project-level access checks alone are not treated as proof
of issue-level or page-level authorization; the live verification matrix records
the actual behavior per surface.

### T2. Approval authorization bypass

Threat: a non-manager confirms or dismisses a drift signal, or the
fallback reviewer identity is hijacked (e.g. by being the first to open
the app).

Mitigation: server-side manager authz on every approval action
(src/registry/authz.ts); dismissal requires a typed reason; the fallback
reviewer comes only from the trusted app lifecycle event payload
(installer accountId, first-wins), never from the first app opener;
resolvers record nothing about openers.
[unit-tested: test/authz.test.ts, test/approval.test.ts,
test/lifecycle-installer.test.ts, test/fallback-default.test.ts]
[not yet verified: unauthorized confirm attempt, manager confirm,
fallback-hijack attempt; lifecycle log line still unexplained on
2.13->2.14; trigger module confirmation in the developer console pending]

### T3. Concurrent or interrupted writes

Threat: two simultaneous confirms create duplicate Jira review issues; a
crash between Jira issue creation and local persistence orphans or
duplicates state; concurrent audit writes fork the hash chain.

Mitigation: per-decision operation lock with orphan adoption (an
interrupted attempt's Jira issue is adopted, not duplicated), 10-minute
stale-lock reclamation, lock release on Jira failure; per-decision
serialized audit writer with FAIL_IF_EXISTS + jittered retry.
[unit-tested: test/audit-concurrency.test.ts - "two overlapping confirms
create exactly one Jira issue", orphan adoption, stale-lock reclaim]
[not yet verified: live simultaneous-confirm run, kill-window test,
exactly-one-issue verification, chain-consistency check after concurrent
writes]

### T4. Audit tampering

Threat: stored history is altered, reordered, or truncated to hide drift
or fake approvals.

Mitigation: append-only decision-event chain; each entry's SHA-256 covers
its payload and the previous hash; verifyChain re-hashes the whole chain.
The chain is for detection (verified by unit tests; the app has no screen that runs the check), not tamper-proof (a site admin
with app storage access could rewrite it; that is the Forge platform trust
boundary, stated as such). Since 2.11.0 a head anchor (entry count and head hash) is written to a
separate record after each append, so deleting the newest entries is
detected. Limit: someone who can delete both the entries and the anchor
record is not detected, and chains older than 2.11.0 are unanchored until
their next append. [unit-tested: test/audit.test.ts]

### T5. Injection through content

Threat: hostile text in Jira comments, issue titles, or Confluence pages
manufactures a confirmed drift violation, or hijacks the Rovo agent into
mutating or inventing data.

Mitigation (drift engine): confirmed rules consume only structured event
fields (status, fixVersions, dates, links). Free text can only produce
potential-only review items for a human. [unit-tested: test/rules.test.ts]
Mitigation (Rovo): the agent is structurally read-only - only GET actions
are registered, so there is no mutation action to invoke; its prompt
forbids mutations and unsourced claims; actions apply the asking user's
permissions (T1). [unit-tested: test/rovo-actions.test.ts]
[verified on install: one live mutation refusal captured 2026-12-02 (see docs/ROVO_RELIABILITY.md); not yet verified: prompt-injection test with
hostile instructions planted in synthetic Jira/Confluence content,
citation-verbatim check, and confirmation of which installation's store
the actions read]

### T6. Excessive permissions / data egress

Threat: the app exfiltrates tenant data or operates with broader
privileges than needed.

Mitigation: 7 OAuth scopes (read:jira-work, write:jira-work,
read:jira-user, read:confluence-content.summary,
read:confluence-content.all, search:confluence, storage:app); no
external.fetch permissions, no remote backends, no analytics, no
telemetry. write:jira-work exists solely to create the single review issue
on manager confirm; Confluence scopes are read/search only.
Decision (owner, 2026-12-02): NO webtrigger bridge and no
external.fetch.backend for this submission, specifically to keep the
consent screen and egress surface unchanged; the bridge design is archived
as a post-competition option (docs/CROSS_PRODUCT_STORAGE.md,
docs/POST_COMPETITION_BRIDGE_TEXT.md). No public
webtrigger endpoint is used.
[not yet verified: forge lint + deploy record; consent-screen wording
verbatim from the production install]

### T7. Cross-product storage assumption

Threat (process, not code): earlier drafts claimed Jira and Confluence
installations share one store; a Confluence-side write would have landed
in an invisible store.

Resolution: official storage reference documents per-product-installation
partitioning; observed dev-site behavior is consistent (Confluence
stored=0 vs 2 Jira-side) but was not independently proven by a write.
Confluence is scoped to health display only (final owner decision);
macro-side registration is paused with a user-visible note so no write can
silently land in the wrong store. All docs use the documented/consistent
wording. [not yet verified: macro retest incl. paused-notice render]

### T8. Demo-data contamination

Threat: synthetic demo content is mistaken for real customer data, or seed
data leaks into a judge's evaluation as "real" usage.

Mitigation: the demo seed is explicitly labelled SYNTHETIC in the record
and the UI, is idempotent with repair-in-place, and lives in a dedicated
test project (PAY). [unit-tested] [verified on install: seed flow]

## Residual risks accepted for submission

- Audit chain detection works within the Forge trust boundary (T4); unit-tested only, no live check screen.
- Company-managed (DEM) panel visibility unresolved; disclosed in README,
  INSTALLATION and the submission text instead of claimed [not yet verified].
- Rovo action storage-installation affinity unverified until activation;
  if actions read an empty store, that is surfaced, not worked around (not yet verified).
- Lifecycle log line absence after 2.13/2.14 upgrades unexplained;
  fallback identity capture is code-verified; live log confirmation not yet verified.
