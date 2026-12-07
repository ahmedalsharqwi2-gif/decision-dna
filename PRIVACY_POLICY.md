# DecisionDNA Privacy Policy

Last updated: 2 December 2026. Contact: ahmedalsharqwi2@gmail.com

DecisionDNA is a Forge app for Jira and Confluence that records team decisions and flags when later changes put those decisions at risk. This policy describes what the app does with data, based on a review of its source code and manifest (manifest.yml, docs/DATA_MODEL.md, docs/SECURITY_PRIVACY.md in this repository).

## What the app stores
All app data is kept in Forge hosted storage (Custom Entity Store) for your installation:
- Decision records: title, description, status, conditions, assumptions, dependencies, expected outcomes, risk score and factors, drift state.
- References to linked evidence (type, ID, relation, criticality, content hash). The app does not copy Jira issues or Confluence pages.
- Drift signals, manager review records (including dismissal reasons you type), per-project settings, install bookkeeping, operation locks, and an append-only audit chain of changes.

Personal data: Atlassian account IDs (opaque identifiers) of decision owners, approvers, managers and people who act in the app. Names and email addresses are not stored by the app. Display names are looked up live from Jira when a screen needs them. Free text you type (titles, assumptions, dismissal reasons) is stored as you entered it, so avoid putting personal data in it.

## Why
To show decision history, detect drift, route reviews to managers, and keep an audit trail.

## Where data lives and who sees it
Data is stored in Forge storage provided by Atlassian, separately for each installation (Jira and Confluence installations have separate stores). The app declares no external network access in its manifest and does not send data to the developer or to third-party services. The developer does not have a copy of your data. Access to app data inside Jira and Confluence follows project permissions and the app's manager checks.

## Jira, Confluence and Rovo
- Jira: the app reads issues, projects and user references, and creates a review issue when a manager confirms a drift signal (scopes: read:jira-work, write:jira-work, read:jira-user).
- Confluence: the app reads page content and summaries to link decisions to pages (read:confluence-content.summary, read:confluence-content.all). It does not write to Confluence.
- Rovo: the DecisionDNA Analyst agent runs inside Atlassian Rovo. It reads app data through read-only actions that apply the asking user's permissions. Rovo's own handling of prompts and responses is governed by Atlassian's terms and policies, not by this app.
- Storage scope: storage:app.

## Retention and deletion
The app does not delete decision data automatically. Data stays in your installation's storage until it is removed. Uninstalling the app removes it from your site under Atlassian's Forge uninstall behaviour. To ask for deletion of specific records or help with a data request, email ahmedalsharqwi2@gmail.com with your site URL; I will respond and act on requests I can verify. Audit-chain entries are designed to be append-only, so deletion of individual entries may not be possible without removing the whole installation data.

## Limits of this policy
This policy makes no certification or regulatory-compliance claims. The app is a hackathon project. Permission isolation is covered by automated tests; no capture of a live two-account run exists, so it is not claimed as live-verified.

## Changes
Updates are published in this file with a new date.
