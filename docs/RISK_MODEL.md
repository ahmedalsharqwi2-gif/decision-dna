# DecisionDNA risk model

The risk score is a weighted 0-100 measure of a decision's current exposure.
It is recomputed and persisted on the decision record every time drift rules
run for that decision, and a `risk-recalculated` entry is appended to the
decision's audit chain whenever the score changes.

## Formula

```
score = round(100 * min(1, SUM(weight_i * factor_i)))
```

Six factors (src/risk/model.ts, `RISK_WEIGHTS`):

| Factor | Weight | Value source |
| --- | --- | --- |
| violations | 0.30 | Open confirmed-drift signals on the decision |
| evidenceCriticality | 0.20 | Worst linked evidence criticality (critical 1.0, high 0.7, medium 0.4, low 0.2) |
| dependencyImportance | 0.15 | Worst affected dependency importance (blocker 1.0, critical 0.7, normal 0.3) |
| changeSeverity | 0.15 | Severity of the triggering change, mapped per rule, 0..1 |
| decisionAge | 0.10 | Time since `decidedAt` |
| reviewDeadline | 0.10 | Proximity to / breach of `reviewDeadline` |

Each factor contributes `weight * value` points; the full per-factor
breakdown (name, weight, value, contribution, explanation) is persisted on
the decision record as `riskFactors` and shown in the Jira issue panel, the
project/global pages, and returned by the Rovo analyst actions, so any score
can be explained factor by factor.

## Bands

| Band | Score |
| --- | --- |
| low | 0-24 |
| moderate | 25-49 |
| high | 50-74 |
| critical | 75-100 |

`riskBand(score)` in src/risk/model.ts is the single source of truth.

## Score vs signal severity

The band describes the **whole decision's** exposure. A signal's severity
describes the **single worst signal**. They answer different questions and
can legitimately diverge: one critical-severity signal on an otherwise clean
decision moves the score only partly, so "critical severity" with a moderate
score is expected, not a bug. The issue panel states this distinction next
to the score.

## Guarantees

- Deterministic: same inputs, same score (pinned by test/risk.test.ts and
  test/risk-band.test.ts).
- Bounded: clamped to 0-100 before rounding.
- Explainable: no hidden terms; every point traces to a persisted factor.
- Audited: every change is an audit-chain event with the new breakdown.
