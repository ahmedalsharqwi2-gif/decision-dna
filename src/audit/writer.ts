import { auditHeadClaimKey, auditHeadKey, decisionEventKey } from '../domain/keys';
import { ENTITY, type AuditRecordInput, type DecisionEventRecord } from '../domain/types';
import type { EntityStore } from '../storage/entity-store';
import { appendAudit, type ChainAnchor } from './chain';

/**
 * Shared audit-chain append with conflict retry (section 12).
 *
 * The chain head is read, the next entry is keyed by timestamp + sequence,
 * and the write uses FAIL_IF_EXISTS. Two concurrent appends can compute the
 * same sequence key; the loser's write is skipped by the store, which we
 * detect and retry against the fresh head, with jitter so cross-process
 * contenders do not collide in lockstep. A fork is therefore impossible
 * without an error surfacing: after maxAttempts conflicts we throw rather
 * than silently dropping the audit entry.
 *
 * Same-process appends are serialized per decision (the in-process queue
 * below), which covers the common case of one invocation handling several
 * mutations for the same decision. Cross-process conflicts (two Lambda
 * invocations) are covered by the retry loop.
 *
 * Audit semantics: an entry records the INTENT to mutate, written before the
 * mutation itself, so a crash never produces an unaudited change. The audit
 * chain is tamper-evident (edits, gaps and reordering are detectable), not
 * tamper-proof. After every append a head anchor (entry count + head hash)
 * is written to a separate record, so deleting the newest entries is
 * detected by verifyChain. An adversary who can delete both the entries and
 * the anchor record is still not detected: the store has no write-once
 * medium, so this is detection of partial loss, not tamper-proofing.
 */
export async function appendDecisionAudit(
  store: EntityStore,
  input: AuditRecordInput,
  maxAttempts = 5,
): Promise<DecisionEventRecord> {
  const previous = queues.get(input.decisionId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(() => appendWithRetry(store, input, maxAttempts));
  queues.set(input.decisionId, run);
  try {
    return await run;
  } finally {
    if (queues.get(input.decisionId) === run) queues.delete(input.decisionId);
  }
}

const queues = new Map<string, Promise<DecisionEventRecord | void>>();

async function appendWithRetry(
  store: EntityStore,
  input: AuditRecordInput,
  maxAttempts: number,
): Promise<DecisionEventRecord> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rows = await store.queryByPartition<DecisionEventRecord>(ENTITY.decisionEvent, 'by-decision', input.decisionId);
    const prev = rows.length > 0 ? rows[rows.length - 1]!.value : null;
    const entry = appendAudit(prev, input);
    const result = await store.set(
      ENTITY.decisionEvent,
      decisionEventKey(input.decisionId, input.at, rows.length),
      entry,
      { failIfExists: true },
    );
    if (result === 'written') {
      await advanceAnchor(store, input.decisionId, input.at, rows.length + 1, entry.entryHash);
      return entry;
    }
    // Lost a race against a concurrent writer: back off briefly and re-read the head.
    await new Promise((resolve) => setTimeout(resolve, 5 + Math.floor(Math.random() * 20)));
  }
  throw new Error(
    `Audit append for decision ${input.decisionId} conflicted ${maxAttempts} times; refusing to continue unaudited`,
  );
}

const asAnchor = (rec: { payload?: Partial<ChainAnchor> } | null): ChainAnchor | null => {
  const p = rec?.payload;
  if (p && typeof p.count === 'number' && typeof p.headHash === 'string') return { count: p.count, headHash: p.headHash };
  return null;
};

/**
 * Highest anchor the store holds. The per-count claims are write-once, so they
 * cannot move backwards; the pointer record is kept for older builds and is
 * treated as a lower bound that is probed upwards. Claims are contiguous
 * (count = entries + 1 at each append), so probing stops at the first gap.
 */
export async function readAnchor(store: EntityStore, decisionId: string): Promise<ChainAnchor | null> {
  let best = asAnchor(await store.get<{ payload?: Partial<ChainAnchor> }>(ENTITY.opLock, auditHeadKey(decisionId)));
  let count = best ? best.count : 0;
  for (let probes = 0; probes < MAX_ANCHOR_PROBES; probes++) {
    const claim = asAnchor(
      await store.get<{ payload?: Partial<ChainAnchor> }>(ENTITY.opLock, auditHeadClaimKey(decisionId, count + 1)),
    );
    if (!claim) break;
    best = claim;
    count = claim.count;
  }
  return best;
}

/** Safety bound on the upward probe (one read per entry count). */
const MAX_ANCHOR_PROBES = 5000;

/**
 * The anchor only moves forward. The claim for this count is written with
 * FAIL_IF_EXISTS and is never overwritten, so two writers that both read a
 * stale anchor cannot lower it: the higher claim survives, and readAnchor
 * returns the highest claim rather than whichever pointer was written last.
 */
async function advanceAnchor(
  store: EntityStore,
  decisionId: string,
  at: string,
  count: number,
  headHash: string,
): Promise<void> {
  await store.set(
    ENTITY.opLock,
    auditHeadClaimKey(decisionId, count),
    { name: 'audit-head-count', createdAt: at, payload: { count, headHash } },
    { failIfExists: true },
  );
  const existing = asAnchor(await store.get<{ payload?: Partial<ChainAnchor> }>(ENTITY.opLock, auditHeadKey(decisionId)));
  if (existing && existing.count >= count) return;
  await store.set(ENTITY.opLock, auditHeadKey(decisionId), {
    name: 'audit-head',
    createdAt: at,
    payload: { count, headHash },
  });
}
