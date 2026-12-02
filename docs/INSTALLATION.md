# DecisionDNA installation

## For competition judges (developer-console sharing link)

1. Open the installation link from the Devpost submission (it starts with
   `https://developer.atlassian.com/console/install/`).
2. Sign in with your Atlassian account and pick the cloud site you want to
   install on (any site where you are an admin; a free Jira + Confluence
   site works).
3. Approve the requested scopes (listed and explained in
   docs/MANIFEST.md#permissions; the app makes no external calls).
4. When the install finishes, enable the app on the site if prompted.
5. Open any Jira issue: the **DecisionDNA** glance/panel appears in the
   right sidebar. Click **Load demo data (PAY, synthetic)** in the panel to
   seed a fully synthetic demo decision, or register a real decision with
   the panel's register form.
6. Explore: the project page and global page (Apps -> DecisionDNA), the
   Confluence global page (route `decisiondna`), and the "DecisionDNA
   Decision Health" macro in Confluence.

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
npm ci && npm run build && npm test     # 149 tests
forge lint                              # manifest gate
forge deploy                            # dev environment
forge install --upgrade                 # pick your dev site
```

The Custom UI bundle (static/pages-ui/app.js) is committed; rebuild it only
after editing src/frontend/spa: `esbuild src/frontend/spa/main.js --bundle
--minify --format=iife --outfile=static/pages-ui/app.js`.

After install, run the integrator verification checklist
(REAL_INSTALL_CHECKLIST.md, updated for the final head) and capture the
outputs for docs/JUDGING_EVIDENCE.md.

## Uninstall / data

`forge uninstall` removes the app. All data is in the app's own Custom
Entity Store entities and is removed with the app's storage per Atlassian's
standard lifecycle. No external systems hold any data.
