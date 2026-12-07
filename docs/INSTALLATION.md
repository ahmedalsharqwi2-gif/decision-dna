# DecisionDNA installation

## Judge install links (developer-console sharing links)

- **Jira + Confluence link:** in the Devpost submission form (private
  Additional-info field 7). Checked 2026-12-07: it opens the app page and the
  install picker (Confluence and Jira ticked).
- **Jira-only link:** also in the Devpost Additional-info field (inside the
  steps text of field 8; re-read live 2026-12-07). An earlier version of this
  note said it was missing; that was wrong.

> Note (2026-12-03): both sharing links were rotated on 2026-12-03 as a
> routine security precaution. Any link shared before that date is dead;
> only the links in the current Devpost submission work.

Why two links: the install picker lists only sites that have every product
named in the link. On a fresh free Jira-only site the Jira + Confluence link
did not list the site; the Jira-only link listed it and the install
succeeded (verified 2026-12-02). The links carry only the app's public
install id and a distribution signature; they grant no access to any data.

## For competition judges (steps)

1. Open the installation link from the Devpost submission (it starts with
   `https://developer.atlassian.com/console/install/`).
2. Sign in with your Atlassian account and pick the cloud site you want to
   install on (any site where you are an admin). The install picker only
   lists sites that have every product named in the link. Verified on a
   fresh free Jira-only site: the Jira + Confluence link did not list it,
   while the Jira-only link listed it and installed successfully. So:
   - Site with Jira and Confluence: use the Jira + Confluence link (the one in the Devpost submission).
   - Jira-only site: use the Jira-only link (also in the Devpost Additional-info field, field 8). The Jira + Confluence link did not list a Jira-only site on 2026-12-02.
3. Approve the requested scopes (listed and explained in
   docs/MANIFEST.md#permissions; the app makes no external calls).
4. When the install finishes, enable the app on the site if prompted.
5. Open any Jira issue: the **DecisionDNA** glance/panel appears in the
   right sidebar. Click **Load demo data (synthetic)** in the panel to
   seed a fully synthetic demo decision in a project you choose, or register a real decision with
   the panel's register form.
6. Explore: the project page and global page (Apps -> DecisionDNA), the
   Confluence global page (route `decisiondna`), and the "DecisionDNA
   Decision Health" macro in Confluence.

### Demo data: pick any project you can browse

Open any Jira issue, find **DecisionDNA**, click **Load demo data
(synthetic)**, choose a project from the list (Jira returns only projects
you can browse), then click **Create demo data in <KEY>**. The demo adds two
clearly labelled SYNTHETIC decisions inside DecisionDNA, linked to up to
three existing work items of the chosen project (the project needs at least
one work item). It is created only after you click, it never edits Jira or
Confluence data or existing decisions, and clicking again creates no
duplicates. To see drift, move one of the project's first three work items
(for example KAN-1 on a fresh Kanban space) from Done and back to To Do:
rule R-REOPEN raised risk 45 in live tests (see JUDGING_EVIDENCE.md).

### Rovo agent (Best Agents bonus)

The **DecisionDNA Analyst** agent appears in Rovo once Rovo is activated on
the site. Note (known Forge issue ROVO-1239): if Rovo was activated on the
site *after* the app was installed, the agent can stay unavailable until
the app is redeployed or reinstalled - reinstalling from the same link
fixes it.

The agent is read-only: it answers questions about decisions, drift, risk
and impact with citations, and never changes anything.

## For developers (from source)

Prerequisites: Node 22+, Forge CLI v16+ (`npm i -g @forge/cli`), logged in
(`forge login`).

```bash
git clone https://github.com/ahmedalsharqwi2-gif/decision-dna
cd decision-dna
git checkout dev/decision-dna
npm ci && npm run build && npm test     # 202 tests
forge lint                              # manifest gate
forge deploy                            # dev environment
forge install --upgrade                 # pick your dev site
```

The Custom UI bundle (static/pages-ui/app.js) is committed; rebuild it only
after editing src/frontend/spa: `esbuild src/frontend/spa/main.js --bundle
--minify --format=iife --outfile=static/pages-ui/app.js`.

After install, walk the live verification list in
docs/JUDGING_EVIDENCE.md and capture the outputs there.

## Uninstall / data

`forge uninstall` removes the app. All data is in the app's own Custom
Entity Store entities and is removed with the app's storage per Atlassian's
standard lifecycle. No external systems hold any data.
