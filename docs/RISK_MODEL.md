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

## Worked examples: why the demos show 45, 35 and 55

Computed with the real `computeRisk` function (src/risk/model.ts) on 2026-12-07, one open confirmed signal, decision just made, no dependency:

| Case | Score | Arithmetic |
|---|---|---|
| Evidence criticality critical (video scene 5, "0 to 45") | 45 | violations 1/3 x 0.30 = 0.10; evidence 1.0 x 0.20 = 0.20; change severity 1.0 x 0.15 = 0.15 |
| Evidence criticality high (video scene 9, PAY, "35 to 0") | 35 | 0.10 + 0.7 x 0.20 + 0.7 x 0.15 = 0.345, rounded to 35 |
| Same as the first case with the review deadline already passed | 55 | 45 plus 0.10 for an overdue review |
| No open signal | 0 | every factor is 0 (age adds up to 0.10 over 90 days) |

So 45, 35 and 55 are different inputs, not a contradiction. Whether a particular live site had an overdue deadline when it showed 55 was not checked.

