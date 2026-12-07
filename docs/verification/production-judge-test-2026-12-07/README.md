# Production check on decisiondna-judge-test, 2026-12-07 (owner account, read-only)

Screenshot times are UTC (12:16-12:22Z). Signed in as the app owner. Nothing was
written: no Request approval, Register, Load demo data or Install click.

| File | What it shows |
|---|---|
| 1-PAY-1-issue-panel-production.png | PAY-1 panel loads, no error; decision violated, risk 45. |
| 2-KAN-1-issue-panel-production.png | KAN-1 panel loads, no error; decision clear, risk 0, signal resolved. |
| 3-global-page-production.png | Global Overview loads: 3 clear, 1 violated; PAY and KAN decisions. |
| 4-install-link-landing-page.png | The Jira + Confluence judge link opens the app page ("For Confluence, Jira"). |
| 5-install-picker-no-install-done.png | "Get app" opens the install picker (site list, Confluence + Jira ticked). Cancelled, nothing installed. |

Environment evidence: only one DecisionDNA entry is listed under Apps on this
site, the production environment (db5e3eb4...); the panel and global page both
render from iframe host wtpyva-hiwqqxr8l... (the development environment has a
different host, see docs/verification/isolation-2026-12-07/README.md).

Not tested: a second (guest) account on this site, any write action.
