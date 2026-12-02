# DecisionDNA drift rules

Nine rules from the product brief, implemented in src/drift/rules.ts and
evaluated by src/drift/engine.ts on every Jira issue event, Confluence page
event, and the hourly sweep.

## Confirmed-drift rules (structured fields only)

These fire a confirmed violation, create a review item routed to the
project's manager, and feed the risk model. They read only structured event
fields - never free text - so a comment, however worded, can never create a
violation.

| Rule | Trigger |
| --- | --- |
| R-REOPEN | Evidence issue transitioned back to reopened/in-progress after done |
| R-BLOCKED-DEP | A blocker dependency issue became blocked |
| R-REMOVED-REQ | Requirement removed from the release's scope (fixVersions) |
| R-DEADLINE-CHANGE | Release date changed on a watched version |
| R-INVALID-ASSUMPTION | A structured assumption condition demonstrably contradicted |
| R-OVERDUE-REVIEW | `reviewDeadline` passed with the decision still unreviewed (sweep) |

## Potential-only rules (review queue, never violations)

These surface as potential drift for human review. They indicate suspicion,
not proof.

| Rule | Trigger |
| --- | --- |
| R-CONTRADICT-COMMENT | A comment contradicts the decision (text analysis, always potential) |
| R-STALE | Decision unreviewed beyond its staleness window (sweep) |
| R-PAGE-EDIT | Source Confluence page edited after `decidedAt`. Potential-only because an edit alone does not prove a structured condition was contradicted; a manager reviews the diff. |

## Invariants (unit-tested)

- Confirmed kind is reachable only from structured event fields.
- Signals dedupe: re-firing the same rule on the same decision updates the
  open signal instead of duplicating (FAIL_IF_EXISTS + read-before-write).
- Every rule firing carries source references (issue keys, version ids,
  page ids) that flow into the audit chain and Rovo citations.
- Severity (per signal) is independent of the decision-level risk band; see
  docs/RISK_MODEL.md.
