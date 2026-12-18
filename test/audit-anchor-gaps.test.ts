import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { appendAudit, verifyChain } from '../src/audit/chain';
import type { AuditRecordInput, DecisionEventRecord } from '../src/domain/types';
import { ENTITY } from '../src/domain/types';
import { appendDecisionAudit, readAnchor } from '../src/audit/writer';
import { InMemoryEntityStore } from '../src/storage/memory-store';

const rec = (summary: string, at: string): AuditRecordInput => ({
  decisionId: 'd-gap',
  at,
  actorId: 'acct-1',
  action: 'updated',
  field: 'assumptions',
  summary,
});

const T = ['2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z', '2026-12-03T10:00:00.000Z'];

function chainOfThree(): [DecisionEventRecord, DecisionEventRecord, DecisionEventRecord] {
  const e1 = appendAudit(null, rec('created', T[0]!));
  const e2 = appendAudit(e1, rec('assumptions updated', T[1]!));
  const e3 = appendAudit(e2, rec('review approved', T[2]!));
  return [e1, e2, e3];
}

/**
 * Store whose next write to the out-of-chain anchor record is held until
 * released, so a second writer can run its whole append in that window.
 * Models two app instances sharing one platform store: the in-process
 * append queue does not span processes.
 */
class GatedAnchorStore extends InMemoryEntityStore {
  private holdArmed = false;
  private releaseFn: (() => void) | null = null;
  private heldResolve: (() => void) | null = null;
  readonly held: Promise<void>;
  constructor() {
    super();
    this.held = new Promise<void>((resolve) => {
      this.heldResolve = resolve;
    });
  }
  arm(): void {
    this.holdArmed = true;
  }
  release(): void {
    const f = this.releaseFn;
    this.releaseFn = null;
    if (f) f();
  }
  override async set(
    entity: string,
    key: string,
    value: object,
    opts?: { failIfExists?: boolean },
  ): Promise<'written' | 'skipped'> {
    // Hold only the out-of-chain anchor write, as this store's doc says: the
    // append now also writes a sequence claim into the same entity, and that
    // claim must not be what the gate catches.
    if (this.holdArmed && entity === ENTITY.opLock && key.startsWith('lock#audit-head')) {
      this.holdArmed = false;
      await new Promise<void>((resolve) => {
        this.releaseFn = resolve;
        if (this.heldResolve) this.heldResolve();
      });
    }
    return super.set(entity, key, value, opts);
  }
}

describe('verifyChain vs the head anchor: unanchored tail', () => {
  it('a chain longer than its anchor must not report success', () => {
    const [e1, e2, e3] = chainOfThree();
    const anchor = { count: 2, headHash: e2.entryHash };
    const result = verifyChain([e1, e2, e3], anchor);
    assert.equal(
      result.ok,
      false,
      'entries beyond the anchor count are not covered by the anchor, so this must be reported as incomplete verification, not success',
    );
    assert.ok(
      result.problems.some((p) => /incomplete|unanchored|beyond the anchor/i.test(p)),
      `expected an explicit incomplete/unanchored problem, got: ${JSON.stringify(result.problems)}`,
    );
  });
});

describe('anchor update is read-then-write, not atomic', () => {
  it('a stale anchor write rolls the anchor back and the tail goes unnoticed', async () => {
    const store = new GatedAnchorStore();
    // Writer A: the module instance already imported at the top of this file.
    await appendDecisionAudit(store, rec('entry 1', T[0]!));
    assert.equal((await readAnchor(store, 'd-gap'))?.count, 1);

    // A second writer instance: a separate copy of the module, so a separate
    // in-process append queue, exactly like a second app instance.
    const writerPath = require.resolve('../src/audit/writer');
    delete require.cache[writerPath];
    const writerB = require('../src/audit/writer') as typeof import('../src/audit/writer');

    store.arm();
    const slowAppend = appendDecisionAudit(store, rec('entry 2', T[1]!));
    await store.held; // A has written entry 2 and is now blocked before writing the anchor

    await writerB.appendDecisionAudit(store, rec('entry 3', T[2]!)); // B moves the anchor to 3
    assert.equal((await readAnchor(store, 'd-gap'))?.count, 3);

    store.release();
    await slowAppend; // A now writes its stale anchor value

    const rows = await store.queryByPartition<DecisionEventRecord>(ENTITY.decisionEvent, 'by-decision', 'd-gap');
    const anchor = await readAnchor(store, 'd-gap');
    assert.equal(rows.length, 3);
    assert.equal(anchor?.count, 3, 'the anchor must never move backwards');

    // The claim record is write-once, so the highest claim survives the stale
    // pointer write and the anchor still covers every entry.
    const verification = verifyChain(
      rows.map((r) => r.value),
      anchor,
    );
    assert.equal(verification.ok, true, verification.problems.join('; '));
    assert.equal(verification.incomplete, false);
    assert.equal(verification.anchored, true);
  });
});
