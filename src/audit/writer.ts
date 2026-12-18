import { auditHeadClaimKey, auditHeadKey, auditSeqClaimKey, decisionEventKey } from '../domain/keys';
import { ENTITY, type AuditRecordInput, type DecisionEventRecord } from '../domain/types';
import type { EntityStore } from '../storage/entity-store';
import { GENESIS_HASH, computeEntryHash, verifyChain, type ChainAnchor } from './chain';

/**
 * Shared audit-chain append with an atomic sequence claim (section 12).
 *
 * A sequence number is owned by exactly one writer: the writer that wins the
 * write-once claim record for that sequence. The entry key still embeds the
 * timestamp so existing chains keep their ordering, but uniqueness no longer
 * depends on the timestamp, which is what used to let two writers with
 * different timestamps both land at the same sequence and fork the chain.
 *
 * A writer that loses the claim does not assume it won: it adopts the winner's
 * recorded entry hash as its previous hash and takes the next sequence, so the
 * chain stays linear even in the window before the winner's entry record is
 * visible. Same-process appends are serialized per decision by the in-process
 * queue; the claim covers cross-process races (two Lambda invocations).
 *
 * The head anchor is a write-once per-count claim plus a legacy pointer. A
 * conflicting claim for a count that already holds a different head hash is a
 * fork, and it is raised as AuditAnchorConflictError with the verification
 * problems attached instead of being silently dropped.
 *
 * Audit semantics: an entry records the INTENT to mutate, written before the
 * mutation itself, so a crash never produces an unaudited change. The chain is
 * tamper-evident, not tamper-proof: an adversary who can delete both the
 * entries and every anchor record is still not detected.
 */
export class AuditAnchorConflictError extends Error {
  readonly problems: string[];

  constructor(message: string, problems: string[] = []) {
    super(message);
    this.name = 'AuditAnchorConflictError';
    this.problems = problems;
  }
}

interface SeqClaim {
  seq: number;
  at: string;
  prevEntryHash: string;
  entryHash: string;
}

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
  let head = await readAnchor(store, input.decisionId);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const seq = head ? head.count : 0;
    const prevEntryHash = head ? head.headHash : GENESIS_HASH;
    const entryHash = computeEntryHash(input, prevEntryHash);
    const claim: SeqClaim = { seq, at: input.at, prevEntryHash, entryHash };
    const claimed = await store.set(
      ENTITY.opLock,
      auditSeqClaimKey(input.decisionId, seq),
      { name: 'audit-seq', createdAt: input.at, payload: claim },
      { failIfExists: true },
    );
    if (claimed === 'written') {
      const entry: DecisionEventRecord = { ...input, prevEntryHash, entryHash };
      const written = await store.set(
        ENTITY.decisionEvent,
        decisionEventKey(input.decisionId, input.at, seq),
        entry,
        { failIfExists: true },
      );
      if (written !== 'written') {
        throw new AuditAnchorConflictError(
          `audit entry for decision ${input.decisionId} at sequence ${seq} already exists under a different timestamp; refusing to continue unaudited`,
        );
      }
      await advanceAnchor(store, input.decisionId, input.at, seq + 1, entryHash);
      return entry;
    }
    // Lost the sequence claim. The winner owns this sequence; chain from its
    // recorded hash on the next attempt rather than re-reading a head that may
    // not include it yet.
    const existing = await store.get<{ payload?: Partial<SeqClaim> }>(
      ENTITY.opLock,
      auditSeqClaimKey(input.decisionId, seq),
    );
    const won = existing?.payload;
    if (won && typeof won.seq === 'number' && typeof won.entryHash === 'string') {
      head = { count: won.seq + 1, headHash: won.entryHash };
      continue;
    }
    head = await readAnchor(store, input.decisionId);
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
 *
 * The probe starts from the highest count this module instance has already seen
 * for the decision, which keeps it at one read per append in steady state
 * instead of walking the whole chain. The hint is only a lower bound: a claim
 * written by another process is still found by probing upwards.
 */
export async function readAnchor(store: EntityStore, decisionId: string): Promise<ChainAnchor | null> {
  const pointer = asAnchor(await store.get<{ payload?: Partial<ChainAnchor> }>(ENTITY.opLock, auditHeadKey(decisionId)));
  const hints = hintsFor(store);
  const hint = hints.get(decisionId) ?? null;
  let best = pointer;
  if (hint && (!best || hint.count > best.count)) best = hint;
  let count = best ? best.count : 0;
  for (let probes = 0; probes < MAX_ANCHOR_PROBES; probes++) {
    const claim = asAnchor(
      await store.get<{ payload?: Partial<ChainAnchor> }>(ENTITY.opLock, auditHeadClaimKey(decisionId, count + 1)),
    );
    if (!claim) break;
    best = claim;
    count = claim.count;
  }
  if (best) hints.set(decisionId, best);
  return best;
}

/**
 * Highest anchor seen per decision, per store, in this module instance. Only a
 * probe lower bound: it starts the upward walk so the common case costs one
 * read instead of walking the chain. Keyed by the store itself so a hint can
 * never be applied to a different store (a second site, or a test's store).
 */
const anchorHints = new WeakMap<EntityStore, Map<string, ChainAnchor>>();

function hintsFor(store: EntityStore): Map<string, ChainAnchor> {
  let hints = anchorHints.get(store);
  if (!hints) {
    hints = new Map<string, ChainAnchor>();
    anchorHints.set(store, hints);
  }
  return hints;
}

/** Safety bound on the upward probe (one read per entry count). */
const MAX_ANCHOR_PROBES = 5000;

/**
 * The anchor only moves forward. The claim for this count is written with
 * FAIL_IF_EXISTS and is never overwritten, so two writers that both read a
 * stale anchor cannot lower it: the higher claim survives, and readAnchor
 * returns the highest claim rather than whichever pointer was written last.
 *
 * A claim that already exists for this count with a DIFFERENT head hash means
 * two entries claim the same position: that is a fork, and it is raised rather
 * than swallowed, with the chain verification attached.
 */
async function advanceAnchor(
  store: EntityStore,
  decisionId: string,
  at: string,
  count: number,
  headHash: string,
): Promise<void> {
  const claimed = await store.set(
    ENTITY.opLock,
    auditHeadClaimKey(decisionId, count),
    { name: 'audit-head-count', createdAt: at, payload: { count, headHash } },
    { failIfExists: true },
  );
  if (claimed !== 'written') {
    const existing = asAnchor(
      await store.get<{ payload?: Partial<ChainAnchor> }>(ENTITY.opLock, auditHeadClaimKey(decisionId, count)),
    );
    if (existing && existing.headHash !== headHash) {
      const rows = await store.queryByPartition<DecisionEventRecord>(ENTITY.decisionEvent, 'by-decision', decisionId);
      const verification = verifyChain(
        rows.map((r) => r.value),
        await readAnchor(store, decisionId),
      );
      throw new AuditAnchorConflictError(
        `audit anchor conflict for decision ${decisionId} at count ${count}: two different head hashes claim the same position (${existing.headHash.slice(0, 12)} and ${headHash.slice(0, 12)})`,
        verification.problems,
      );
    }
  }
  hintsFor(store).set(decisionId, { count, headHash });
  const pointer = asAnchor(await store.get<{ payload?: Partial<ChainAnchor> }>(ENTITY.opLock, auditHeadKey(decisionId)));
  if (pointer && pointer.count >= count) return;
  await store.set(ENTITY.opLock, auditHeadKey(decisionId), {
    name: 'audit-head',
    createdAt: at,
    payload: { count, headHash },
  });
}
