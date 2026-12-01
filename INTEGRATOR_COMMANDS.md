# Integrator command list — DecisionDNA Tier 1

These are the exact commands for Awn's integrator. The build team never runs
Forge commands and never pushes; everything below runs on the integrator's
machine. Free tiers only. No tokens in chat: the Forge API token goes in the
vault / environment only.

## 0. Unpack the code

The delivery is a git bundle (`decision-dna-tier1.bundle`) containing the
branch `dev/decision-dna`:

```sh
git clone decision-dna-tier1.bundle decision-dna
cd decision-dna
git checkout dev/decision-dna
```

Or, to add it to the existing repo instead:

```sh
cd decision-dna           # existing clone of github.com/ahmedalsharqwi2-gif/decision-dna
git fetch ../decision-dna-tier1.bundle dev/decision-dna:dev/decision-dna
git checkout dev/decision-dna
```

The bundle is a full repo: `git bundle verify decision-dna-tier1.bundle`
confirms integrity and the prerequisites (none, it is a root history).

## 1. Local verification (no Forge site needed)

```sh
npm ci
npm run build
npm test
```

Expected: 58 tests, 0 failures. The exact output from the build team's run is
in `test-output.txt` at the repo root for comparison.

## 2. One-time Forge setup (needs the dev site + Forge CLI login)

```sh
npm install -g @forge/cli@latest
forge login                 # browser-based; API token stays local
forge register              # one time: creates the app, writes the app id into manifest.yml
```

`forge register` rewrites `manifest.yml` with the real app id. Commit that
change on `dev/decision-dna` afterwards.

## 3. Deploy and install on the dev site

```sh
forge lint                  # manifest + permissions sanity check
forge deploy                # development environment (default)
forge install --site <yoursite>.atlassian.net --product jira --product confluence
```

If the site needs to be provisioned first: `forge site provision` and follow
the prompts, or use `forge install --demo-site` for an Atlassian-provided demo
site.

## 4. After schema or code changes

```sh
forge deploy
forge install --upgrade --site <yoursite>.atlassian.net --product jira --product confluence
```

Important: Custom Entity Store entities, attributes, and indexes cannot be
deleted once deployed to an environment. The schema in this chunk is intended
to be the frozen Tier 1 schema, so deploy only after review.

## 5. Pushing

The integrator owns the GitHub remote. After local verification:

```sh
git push origin dev/decision-dna
```

Do not push to `main`; all work stays on `dev/decision-dna` per the build
protocol.
