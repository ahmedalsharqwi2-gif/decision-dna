# Second-account isolation run, 2026-12-07

Read-only run on decisiondna-dev1.atlassian.net by a second Atlassian account
(a guest limited to the Demo Two / DEM space). Screenshot times are UTC
(12:09-12:11Z). No write action, no permission change.

| File | What it shows |
|---|---|
| 1-DEM-1-issue-panel-dev-env-read-only.png | DEM-1 panel: "viewer read-only", DEM decisions only. Rendered by the DEVELOPMENT environment (iframe host o5kqyi...), not production. |
| 2-PAY-1-no-permission.png | PAY-1: "You don't have permission to view this space". |
| 3-ERP-1-no-permission.png | ERP-1: same denial. |
| 4-DM-1-no-permission.png | DM-1: same denial. |
| 5-global-page-production-env.png | Global page, production environment (iframe host 14owbdj...): DEM only. Production storage held only DEM decisions then, so this does not show filtering. |
| 6-global-page-development-env.png | Global page, development environment: DEM decisions only. The owner saw DEM and PAY decisions on the same page at 12:01Z, so PAY was filtered out for the guest. |

Not tested: the production issue panel as the guest, the judge-test site,
write attempts by a read-only user, Confluence, Rovo.
