# Two-person Confirm on the DEVELOPMENT environment, 2026-12-07 (development only)

This is a development-environment test on decisiondna-dev1 (project DEM, synthetic data). It is NOT a production test.

To let a second account act as reviewer, a temporary, uncommitted change listed the owner and a second test account ("Test Two (SYNTHETIC)") as managers of project DEM. It was deployed to the development environment only (2.37.0, 12:52 UTC), tested, then removed: the committed code (main 6a8146a, source unchanged) was redeployed to development as 2.38.0 (12:59 UTC) and the panel went back to "approvals routed to fallback". Production stays at 2.11.0 (12:34 UTC). Versions read from the developer console Environments page. No manifest or scope change.

| File | What it shows |
|---|---|
| 1 | Owner pressed Request approval: signal under-review, review awaiting-manager (decision violated, risk 35). |
| 2 | Owner pressed Confirm on their own request: blocked, "The requester of a review cannot approve their own review; another authorized reviewer must act". |
| 3 | Second account sees Confirm / Dismiss / Update assumptions. |
| 4 | Second account pressed Confirm: signal under-review, review open, "Final review" offered. |

Not checked: the Jira review task created by Confirm was not opened; Final review was not run. Screenshots are from one run, by Instinct on behalf of the owner; no human watched it live.
