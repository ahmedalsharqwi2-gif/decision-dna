import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeRisk, riskBand } from '../src/risk/model';

describe('risk bands (section 7)', () => {
  it('maps scores to bands at the documented thresholds', () => {
    assert.equal(riskBand(0), 'low');
    assert.equal(riskBand(24), 'low');
    assert.equal(riskBand(25), 'moderate');
    assert.equal(riskBand(49), 'moderate');
    assert.equal(riskBand(50), 'high');
    assert.equal(riskBand(74), 'high');
    assert.equal(riskBand(75), 'critical');
    assert.equal(riskBand(100), 'critical');
  });

  it('hand-calculated example matches the dev-install observation (score 45)', () => {
    // One open confirmed violation of critical severity, no decidedAt, no
    // deadline: 0.30*(1/3) + 0.20*1 + 0.15*1 = 0.45 -> 45. This is exactly
    // the value observed on the real install for the demo decision.
    const result = computeRisk({
      openConfirmedViolations: 1,
      worstContradictedEvidenceCriticality: 'critical',
      changeSeverity: 1,
      now: '2026-12-10T12:00:00.000Z',
    });
    assert.equal(result.score, 45);
    assert.equal(result.band, 'moderate');
    assert.equal(result.factors.length, 6);
    const total = result.factors.reduce((acc, f) => acc + f.contribution, 0);
    assert.equal(Math.round(100 * Math.min(1, total)), 45);
    // The severity-vs-score distinction: one critical signal yields a
    // moderate aggregate band - the UI must show both labels, not conflate.
    assert.notEqual(result.band, 'critical');
  });

  it('saturates the violations factor at 3 open confirmed violations', () => {
    const result = computeRisk({
      openConfirmedViolations: 5,
      worstContradictedEvidenceCriticality: 'critical',
      worstAffectedDependencyImportance: 'blocker',
      changeSeverity: 1,
      decidedAt: '2025-01-01T00:00:00.000Z',
      reviewDeadline: '2026-01-01T00:00:00.000Z',
      now: '2026-12-10T12:00:00.000Z',
    });
    assert.equal(result.score, 100);
    assert.equal(result.band, 'critical');
    const violations = result.factors.find((f) => f.name === 'violations')!;
    assert.equal(violations.value, 1);
  });
});
