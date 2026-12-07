# Production guest and write-path run, 2026-12-07 (app 2.11.0, production environment)

Site: decisiondna-judge-test.atlassian.net (our own synthetic test site). Production environment is the only install there.

Setup (made for this test): second account ahmedalsharqwi2+test2 added as a Member of the Judge Test (KAN) space only, which created the site user; the Payments Rollout (PAY) space was switched from Open to Private so that account cannot browse it.

| File | What it shows |
|---|---|
| 1-guest-test2-PAY-1-denied-by-Jira.png | Guest opens PAY-1: Jira says "We can't show this space". |
| 2-guest-global-overview-KAN-only.png | Guest on the DecisionDNA global page (production): 2 decisions, both KAN. No PAY decision, no PAY numbers in the counts. |
| 3-guest-registry-KAN-only.png | Registry: the project filter offers KAN only, two KAN decisions. |
| 4-guest-review-queue.png | Review queue: empty for the guest. |
| 5-owner-confluence-global-page-production-2.11.0.png | Owner, Confluence global page on production (dev1 site): loads, shows the Confluence registry (2 flagged demo decisions). |
| 6-owner-dev-env-after-request-approval-and-dismiss.png | Owner, development environment on dev1 (DEM-1): after Request approval and Dismiss with a reason, decision clear, risk 0. |

Also seen (text read from the page, no saved screenshot): on production 2.11.0 as owner on judge-test, Request approval on PAY-1 moved the signal to under-review with review awaiting-manager, and Dismiss with a reason moved it to dismissed, decision clear, risk 0. The KAN-1 panel as the guest reads "viewer read-only".

| 7-owner-confluence-macro-page-2.11.0.png | Owner, dev1 Confluence page "DecisionDNA Confluence demo (SYNTHETIC)": the DecisionDNA Decision Health macro renders its decision list and the Confluence-side registry panel. The decision it lists is also in the production Confluence registry shown in file 5 (same storage), so the macro ran against the production install. |

Not covered: the Confirm button (the app blocks self-approval, so it needs a second manager account). Rovo agent chat: no Rovo chat entry is available in this free site's navigation (the /rovo/chat path on dev1 is a dead link), so it could not be driven; the Rovo evidence is still the 2026-12-02 action invocations.
