# Security audit log: credentials and install links

Status: in progress. Dated 2026-12-03 (Cairo time). Each step is marked DONE only when it was actually run.

## 1. Repository history scan (DONE, 2026-12-03 11:06)
Scope: the 74 commits reachable from 7a98b15 (branches main and dev/decision-dna, no tags) and all 76 local refs.
Method: pattern search over every commit's files (excluding package-lock.json) for GitHub, Atlassian, AWS, Slack, Google and OpenAI token formats, private-key headers, password/secret/token assignments and install-link signatures; list of file names ever tracked.
Findings:
- Install-link signatures (Jira link and Jira+Confluence link) in docs/INSTALLATION.md in about 25 commits, from e3a870b to 9104519. Removed from the tree in 7a98b15. These links only install the app on a site the installer owns. They carry no account credentials.
- No API keys, access tokens, passwords or private keys found. No .env, key, certificate or credential file was ever tracked.
- No user data found. Demo data is synthetic.
- The maintainer contact address appears in PRIVACY_POLICY.md and TERMS_OF_SERVICE.md (decision pending).
History was not rewritten and nothing was force-pushed.

## 2. Maintainer GitHub token rotation (DONE, 2026-12-03 11:27)
- A classic personal access token with broad scopes was printed once in an internal tool error message. It was in no file, commit or message.
- A new classic token limited to repo and workflow was created (30 days) and stored in the credential store. The old token was deleted on GitHub. A request with the old token now returns HTTP 401. A request and a git ls-remote with the new token succeed.
- The credential store entry was updated in place.


## 2b. Repository permissions (DONE, 2026-12-03 11:38, read through the GitHub API)
- Source code is provided in the review package. A public repository link is to be confirmed by the owner; this file does not assert one.
- One collaborator: the owner. No deploy keys, no webhooks, no Actions secrets, no workflows.
- Secret scanning and push protection: enabled. Dependabot security updates: disabled (dependency findings are tracked in docs/DEPENDENCY_AUDIT_ASSESSMENT.md).
- Branch protection on main: none. History rewrite and force push are not planned; protection is an owner decision.

## 2c. Forge app permissions and external access (DONE, from manifest.yml at 7a98b15)
- Scopes: read:jira-work, write:jira-work, read:jira-user, read:confluence-content.summary, read:confluence-content.all, search:confluence, storage:app. No external egress is declared. The app calls no outside service. Rovo agent access is read-only.
- Atlassian credentials used by the build: a Forge API token held outside the repository. It was never committed (history scan, section 1).
- AI use: native Rovo only. No external AI service.

## 3. Install-link rotation (DONE, 2026-12-03 11:40, with one stated limit)
- Before: both old links (Jira-only, Jira+Confluence) opened the Atlassian install page.
- Action: "Generate new link" in the Forge developer console (Distribution). The console states that this disables the current link.
- After: both old links show "Invalid link: This installation link isn't valid". Both new links open the install page with the app name, vendor, the permission list (the manifest scopes in section 2c) and the site picker. The picker was opened and left at the unchecked Install button.
- Existing installs: forge install list shows 7 installations (production and development on the owner's own test sites), all up to date, before and after.
- Limit: no install was completed on a new clean site. Every site the owner administers already has the app, and a new site needs a new Atlassian trial, which was not approved. The install flow itself is the standard Atlassian one.
- The new links are not in this repository. They are given to judges through the submission form only.

## 4. Open limits
- Permission isolation is covered by automated tests. Independent two-account live verification has not been performed.
