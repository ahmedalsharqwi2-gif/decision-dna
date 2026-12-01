import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeRisk } from '../src/risk/model';

describe('risk model', () => {
  it('scores 0 when nothing is wrong', () => {
    const r = computeRisk({ openConfirmedViolations: 0, now: '2026-12-10T00:00:00.000Z' });
    assert.equal(r.score, 0);
    assert.ok(r.factors.every((f) => f.contribution === 0));
  });

  it('matches a hand-computed full example', () => {
    // violations: 1 -> 1/3 * 0.30 = 0.10
    // evidence criticality critical -> 1.0 * 0.20 = 0.20
    // dependency blocker -> 1.0 * 0.15 = 0.15
    // change severity 1.0 -> 0.15
    // decision age 45d -> 0.5 * 0.10 = 0.05
    // review overdue -> 1.0 * 0.10 = 0.10
    // total 0.75 -> score 75
    const r = computeRisk({
      openConfirmedViolations: 1,
      worstContradictedEvidenceCriticality: 'critical',
      worstAffectedDependencyImportance: 'blocker',
      changeSeverity: 1,
      decidedAt: '2026-10-26T00:00:00.000Z',
      reviewDeadline: '2026-12-01T00:00:00.000Z',
      now: '2026-12-10T00:00:00.000Z',
    });
    assert.equal(r.score, 75);
  });

  it('caps at 100', () => {
    const r = computeRisk({
      openConfirmedViolations: 9,
      worstContradictedEvidenceCriticality: 'critical',
      worstAffectedDependencyImportance: 'blocker',
      changeSeverity: 1,
      decidedAt: '2025-01-01T00:00:00.000Z',
      reviewDeadline: '2026-01-01T00:00:00.000Z',
      now: '2026-12-10T00:00:00.000Z',
    });
    assert.equal(r.score, 100);
  });

  it('explains every factor so the score is never a black box', () => {
    const r = computeRisk({
      openConfirmedViolations: 2,
      worstContradictedEvidenceCriticality: 'high',
      now: '2026-12-10T00:00:00.000Z',
    });
    assert.equal(r.factors.length, 6);
    for (const f of r.factors) {
      assert.ok(f.explanation.length > 0, `factor ${f.name} has an explanation`);
    }
  });

  it('treats a deadline within 3 days as 0.7', () => {
    const r = computeRisk({
      openConfirmedViolations: 0,
      reviewDeadline: '2026-12-12T00:00:00.000Z',
      now: '2026-12-10T00:00:00.000Z',
    });
    const deadline = r.factors.find((f) => f.name === 'reviewDeadline')!;
    assert.equal(deadline.value, 0.7);
    assert.equal(r.score, 7);
  });
});
