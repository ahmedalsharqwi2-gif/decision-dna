import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { appendDecisionAudit, AuditAnchorConflictError, readAnchor } from '../src/audit/writer';
import { verifyChain } from '../src/audit/chain';
import { auditHeadClaimKey } from '../src/domain/keys';
import { ENTITY, type AuditRecordInput, type DecisionEventRecord } from '../src/domain/types';
import { InMemoryEntityStore } from '../src/storage/memory-store';

/**
 * Writer race on the audit chain (Ahmed review, 18 Dec; cases from Aoun's
 * writer-race test, driven through the real writer instead of a copy of its
 * key logic).
 *
 * The old failure: two writers read the same head, each computed the same
 * sequence, and because the entry key also embeds the timestamp, both writes
 * landed and the chain forked with two entries chaining from genesis.
 */

const D = 'd-writer-race';

type WriterModule = typeof import('../src/audit/writer');

/** A second, independent copy of the writer module: its own in-process append
 * queue, which is how a second Lambda invocation behaves. */
function secondWriter(): WriterModule {
  const path = require.resolve('../src/audit/writer');
  delete require.cache[path];
  const copy = require(path) as WriterModule;
  delete require.cache[path];
  return copy;
}

const rec = (at: string, actorId: string): AuditRecordInput => ({
  decisionId: D,
  at,
  actorId,
  action: 'updated',
  field: 'assumptions',
  summary: `${actorId} appended`,
});

async function rowsOf(store: InMemoryEntityStore) {
  return store.queryByPartition<DecisionEventRecord>(ENTITY.decisionEvent, 'by-decision', D);
}

async function race(store: InMemoryEntityStore, atA: string, atB: string) {
  const writerB = secondWriter();
  return Promise.allSettled([
    appendDecisionAudit(store, rec(atA, 'writer-A')),
    writerB.appendDecisionAudit(store, rec(atB, 'writer-B')),
  ]);
}

describe('writer race on the audit chain (Ahmed review, 18 Dec)', () => {
  it('different timestamps at the same count must not both land at that count', async () => {
    const store = new InMemoryEntityStore();
    const outcomes = await race(store, '2026-12-18T10:00:00.000Z', '2026-12-18T10:00:01.000Z');
    assert.deepEqual(
      outcomes.map((o) => o.status),
      ['fulfilled', 'fulfilled'],
      'both appends complete, each at its own sequence',
    );

    const rows = await rowsOf(store);
    const chain = rows.map((r) => r.value);
    assert.equal(chain.length, 2);
    // Exactly one entry per sequence: the position is claimed atomically, not derived from the timestamp.
    assert.deepEqual(
      rows.map((r) => r.key.split('#').pop()),
      ['000000', '000001'],
    );
    assert.equal(chain[0]!.prevEntryHash, '0'.repeat(64));
    assert.equal(chain[1]!.prevEntryHash, chain[0]!.entryHash, 'the second entry chains from the first');

    const anchor = await readAnchor(store, D);
    assert.equal(anchor?.count, 2);
    const verification = verifyChain(chain, anchor);
    assert.equal(verification.ok, true, verification.problems.join('; '));
    assert.equal(verification.incomplete, false);
  });

  it('control: the same timestamp stays linear too', async () => {
    const store = new InMemoryEntityStore();
    const at = '2026-12-18T10:00:00.000Z';
    const outcomes = await race(store, at, at);
    assert.deepEqual(
      outcomes.map((o) => o.status),
      ['fulfilled', 'fulfilled'],
    );
    const rows = await rowsOf(store);
    const chain = rows.map((r) => r.value);
    assert.equal(chain.length, 2);
    assert.deepEqual(
      rows.map((r) => r.key.split('#').pop()),
      ['000000', '000001'],
    );
    assert.equal(verifyChain(chain, await readAnchor(store, D)).ok, true);
  });

  it('eight concurrent appends from two module copies never fork', async () => {
    const store = new InMemoryEntityStore();
    const writerB = secondWriter();
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        (i % 2 === 0 ? appendDecisionAudit : writerB.appendDecisionAudit)(store, {
          ...rec(`2026-12-18T10:00:0${i}.000Z`, `writer-${i}`),
          field: `f${i}`,
        }),
      ),
    );
    const chain = (await rowsOf(store)).map((r) => r.value);
    assert.equal(chain.length, 8);
    const verification = verifyChain(chain, await readAnchor(store, D));
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });
});

/**
 * A store that always refuses the anchor claim for this decision and keeps a
 * different head hash there, which is what a genuine fork looks like: two
 * entries claiming the same position.
 */
class ConflictingAnchorStore extends InMemoryEntityStore {
  override async set(
    entity: string,
    key: string,
    value: object,
    opts?: { failIfExists?: boolean },
  ): Promise<'written' | 'skipped'> {
    if (entity === ENTITY.opLock && key === auditHeadClaimKey(D, 1)) {
      await super.set(
        entity,
        key,
        { name: 'audit-head-count', createdAt: '2026-12-18T09:00:00.000Z', payload: { count: 1, headHash: 'a'.repeat(64) } },
        { failIfExists: true },
      );
      return 'skipped';
    }
    return super.set(entity, key, value, opts);
  }
}

describe('a conflicting head claim is raised, not hidden', () => {
  it('throws AuditAnchorConflictError and carries the chain problems', async () => {
    const store = new ConflictingAnchorStore();
    await assert.rejects(
      () => appendDecisionAudit(store, rec('2026-12-18T10:00:00.000Z', 'writer-A')),
      (error: unknown) => {
        assert.ok(error instanceof AuditAnchorConflictError, `expected AuditAnchorConflictError, got ${String(error)}`);
        assert.match(error.message, /anchor conflict/i);
        assert.ok(Array.isArray(error.problems));
        return true;
      },
    );
  });
});
