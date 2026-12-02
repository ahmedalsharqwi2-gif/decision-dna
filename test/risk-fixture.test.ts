import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { computeRisk, type RiskInput } from '../src/risk/model';

const FIXTURE = 'docs/fixtures/risk-calculation-fixture.json';
const NOW = '2026-12-10T12:00:00.000Z';
const cases: { name: string; note: string; input: RiskInput }[] = [
  { name: 'no-active-signals', note: 'All signals dismissed or resolved: only time factors remain (the PAY-2 regression baseline).', input: { openConfirmedViolations: 0, decidedAt: '2026-11-20T09:00:00.000Z', now: NOW } },
  { name: 'one-confirmed-critical-evidence', note: 'One confirmed violation with critical evidence contradicted.', input: { openConfirmedViolations: 1, worstContradictedEvidenceCriticality: 'critical', changeSeverity: 1, decidedAt: '2026-11-20T09:00:00.000Z', now: NOW } },
  { name: 'two-confirmed-blocker-dependency', note: 'Two confirmed violations, blocker dependency affected.', input: { openConfirmedViolations: 2, worstContradictedEvidenceCriticality: 'critical', worstAffectedDependencyImportance: 'blocker', changeSeverity: 1, decidedAt: '2026-11-20T09:00:00.000Z', now: NOW } },
  { name: 'overdue-review-no-violation', note: 'Review deadline passed, nothing contradicted.', input: { openConfirmedViolations: 0, decidedAt: '2026-10-01T09:00:00.000Z', reviewDeadline: '2026-12-01T00:00:00.000Z', now: NOW } },
];

describe('synthetic risk-calculation fixture (machine-readable, all data synthetic)', () => {
  const actual = cases.map((c) => ({ ...c, expected: computeRisk(c.input) }));
  if (process.env.WRITE_FIXTURE === '1') {
    writeFileSync(FIXTURE, JSON.stringify({ synthetic: true, model: 'docs/RISK_MODEL.md', cases: actual }, null, 2) + '\n');
  }
  it('committed fixture equals current model output', () => {
    const fx = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    assert.equal(fx.synthetic, true);
    assert.deepEqual(fx.cases, JSON.parse(JSON.stringify(actual)));
  });
  it('score ordering is sensible', () => {
    const s = Object.fromEntries(actual.map((c) => [c.name, c.expected.score])) as Record<string, number>;
    assert.ok(s['two-confirmed-blocker-dependency']! >= s['one-confirmed-critical-evidence']!);
    assert.ok(s['one-confirmed-critical-evidence']! > s['no-active-signals']!);
  });
});
