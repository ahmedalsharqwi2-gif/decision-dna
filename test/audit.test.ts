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

describe('audit head anchor (newest-entry deletion)', () => {
  it('detects deletion of the newest entries and accepts a lagging anchor', async () => {
    const { InMemoryEntityStore } = await import('../src/storage/memory-store');
    const { appendDecisionAudit, readAnchor } = await import('../src/audit/writer');
    const { ENTITY } = await import('../src/domain/types');
    const { decisionEventKey, auditHeadKey } = await import('../src/domain/keys');
    const store = new InMemoryEntityStore();
    const ats = ['2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z', '2026-12-03T10:00:00.000Z'];
    for (const at of ats) await appendDecisionAudit(store, rec('step ' + at, at));
    const rows = () => store.queryByPartition<DecisionEventRecord>(ENTITY.decisionEvent, 'by-decision', 'd-1');
    const anchor = await readAnchor(store, 'd-1');
    assert.equal(anchor?.count, 3);
    assert.equal(verifyChain((await rows()).map((r) => r.value), anchor).ok, true);
    assert.equal(verifyChain((await rows()).map((r) => r.value), anchor).anchored, true);
    // a chain without an anchor still verifies, flagged as unanchored
    assert.equal(verifyChain((await rows()).map((r) => r.value), null).anchored, false);
    // delete the newest entry: the chain alone still verifies, the anchor catches it
    await store.delete(ENTITY.decisionEvent, decisionEventKey('d-1', ats[2]!, 2));
    const cut = (await rows()).map((r) => r.value);
    assert.equal(verifyChain(cut).ok, true);
    const detected = verifyChain(cut, anchor);
    assert.equal(detected.ok, false);
    assert.ok(detected.problems.some((p) => p.includes('newest entries deleted')));
    // delete the whole chain
    for (const at of [ats[0]!, ats[1]!]) await store.delete(ENTITY.decisionEvent, decisionEventKey('d-1', at, ats.indexOf(at)));
    assert.equal(verifyChain([], anchor).ok, false);
    // a lagging anchor leaves the newest entries uncovered: incomplete, not success
    const full = chainOfThree();
    const lagging = verifyChain(full, { count: 2, headHash: full[1].entryHash });
    assert.equal(lagging.ok, false);
    assert.equal(lagging.incomplete, true);
    assert.ok(lagging.problems.some((p) => p.includes('not covered by the anchor')), lagging.problems.join('; '));
    // truncated then re-extended with different content is caught
    assert.equal(verifyChain(full, { count: 3, headHash: 'f'.repeat(64) }).ok, false);
    assert.ok(auditHeadKey('d-1').startsWith('lock#audit-head#'));
  });
});
