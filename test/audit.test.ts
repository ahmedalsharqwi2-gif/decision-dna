import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { appendAudit, verifyChain, stableStringify, GENESIS_HASH } from '../src/audit/chain';
import type { AuditRecordInput, DecisionEventRecord } from '../src/domain/types';

const rec = (summary: string, at: string): AuditRecordInput => ({
  decisionId: 'd-1',
  at,
  actorId: 'acct-1',
  action: 'updated',
  field: 'assumptions',
  summary,
});

function chainOfThree(): [DecisionEventRecord, DecisionEventRecord, DecisionEventRecord] {
  const e1 = appendAudit(null, rec('created', '2026-12-01T10:00:00.000Z'));
  const e2 = appendAudit(e1, rec('assumptions updated', '2026-12-02T10:00:00.000Z'));
  const e3 = appendAudit(e2, rec('review approved', '2026-12-03T10:00:00.000Z'));
  return [e1, e2, e3];
}

describe('audit hash chain', () => {
  it('verifies a clean chain', () => {
    const result = verifyChain(chainOfThree());
    assert.equal(result.ok, true, result.problems.join('; '));
  });

  it('chains the genesis entry from GENESIS_HASH', () => {
    const [e1] = chainOfThree();
    assert.equal(e1.prevEntryHash, GENESIS_HASH);
  });

  it('detects edited content', () => {
    const [e1, e2, e3] = chainOfThree();
    const tampered = { ...e2, summary: 'review approved (cover-up)' };
    const result = verifyChain([e1, tampered, e3]);
    assert.equal(result.ok, false);
    assert.ok(result.problems.some((p) => p.includes('content hash mismatch')));
  });

  it('detects a missing middle entry', () => {
    const [e1, , e3] = chainOfThree();
    const result = verifyChain([e1, e3]);
    assert.equal(result.ok, false);
    assert.ok(result.problems.some((p) => p.includes('gap')));
  });

  it('detects reordered entries', () => {
    const [e1, e2, e3] = chainOfThree();
    const result = verifyChain([e1, e3, e2]);
    assert.equal(result.ok, false);
  });

  it('does not detect a truncated tail (known limit: no external head reference)', () => {
    // Documented limit, pinned here so the claim stays accurate: dropping the
    // newest entries leaves a chain that verifies clean, and an emptied chain
    // verifies clean too. Detecting it needs a head hash stored elsewhere.
    const [e1, e2, e3] = chainOfThree();
    assert.equal(verifyChain([e1, e2]).ok, true);
    assert.equal(verifyChain([]).ok, true);
    assert.equal(verifyChain([e1, e2, e3]).ok, true);
  });

  it('stableStringify is key-order independent', () => {
    assert.equal(stableStringify({ b: 1, a: { d: 2, c: 3 } }), stableStringify({ a: { c: 3, d: 2 }, b: 1 }));
  });
});
