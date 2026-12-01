import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluate } from '../src/drift/engine';
import { RULE } from '../src/drift/rules';
import { baseDecision, ctx, issueUpdated, NOW, DECISION_ID, PROJECT } from './helpers';
import { DEFAULT_CONFIG } from '../src/domain/config';

const config = { ...DEFAULT_CONFIG, watchedProjects: [PROJECT] };

describe('drift engine', () => {
  it('keeps confirmed violations and potential items in separate classes', () => {
    const decision = baseDecision({ sourcePageId: '123456', reviewDeadline: '2026-12-01' });
    // One event that triggers a confirmed rule (reopen) while the overdue
    // review rule is also active; plus a page edit stays potential.
    const result = evaluate(
      DECISION_ID,
      decision,
      ctx({}).evidence,
      issueUpdated('SEC-42', [{ field: 'status', from: 'Done', to: 'To Do' }]),
      config,
      NOW,
    );
    assert.deepEqual(
      result.confirmed.map((f) => f.ruleId).sort(),
      [RULE.OVERDUE_REVIEW, RULE.REOPEN].sort(),
    );
    assert.equal(result.potential.length, 0);
  });

  it('produces no findings for unrelated events', () => {
    const result = evaluate(DECISION_ID, baseDecision(), ctx({}).evidence, issueUpdated('UNRELATED-1', [{ field: 'status', from: 'Done', to: 'To Do' }]), config, NOW);
    assert.equal(result.confirmed.length, 0);
    assert.equal(result.potential.length, 0);
  });

  it('produces stable idempotency fingerprints for identical facts', () => {
    const event = issueUpdated('SEC-42', [{ field: 'status', from: 'Done', to: 'To Do' }]);
    const a = evaluate(DECISION_ID, baseDecision(), ctx({}).evidence, event, config, NOW);
    const b = evaluate(DECISION_ID, baseDecision(), ctx({}).evidence, event, config, NOW);
    assert.equal(a.confirmed[0]!.fingerprint, b.confirmed[0]!.fingerprint);
  });

  it('fingerprints differ when the underlying facts differ', () => {
    const e1 = issueUpdated('SEC-42', [{ field: 'status', from: 'Done', to: 'To Do' }]);
    const e2 = issueUpdated('SEC-42', [{ field: 'status', from: 'Done', to: 'In Progress' }]);
    const a = evaluate(DECISION_ID, baseDecision(), ctx({}).evidence, e1, config, NOW);
    const b = evaluate(DECISION_ID, baseDecision(), ctx({}).evidence, e2, config, NOW);
    assert.notEqual(a.confirmed[0]!.fingerprint, b.confirmed[0]!.fingerprint);
  });
});
