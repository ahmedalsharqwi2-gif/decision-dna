import { createHash } from 'node:crypto';
import type { AuditRecordInput, DecisionEventRecord } from '../domain/types';

/**
 * Tamper-evident audit chain.
 *
 * Every mutation to a decision appends a decision-event record whose
 * entryHash commits to the record content and the previous entry's hash:
 *   entryHash = sha256(stableStringify(record fields) + prevEntryHash)
 * verifyChain re-walks a decision's entries and reports gaps, reordering,
 * or edited content. Genesis entries chain from GENESIS_HASH.
 */

export const GENESIS_HASH = '0'.repeat(64);

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/** Deterministic JSON: object keys sorted recursively, no whitespace. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) as string;
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export function computeEntryHash(record: AuditRecordInput, prevEntryHash: string): string {
  return sha256Hex(stableStringify(record) + prevEntryHash);
}

export function appendAudit(prev: DecisionEventRecord | null, record: AuditRecordInput): DecisionEventRecord {
  const prevEntryHash = prev ? prev.entryHash : GENESIS_HASH;
  return { ...record, prevEntryHash, entryHash: computeEntryHash(record, prevEntryHash) };
}

export interface ChainVerification {
  ok: boolean;
  problems: string[];
  /** True when a head anchor was available and checked; false for chains written before anchors existed. */
  anchored?: boolean;
  /**
   * True when the anchor covers fewer entries than the chain holds: the newest
   * entries are outside the anchor, so the chain is not fully verified. This is
   * never reported as success, even though it can also be the trace of an
   * append that wrote its entry and then failed before moving the anchor.
   */
  incomplete?: boolean;
}

/**
 * Head anchor: kept OUTSIDE the chain (a separate record) after each append,
 * so that deleting the newest entries is detectable: the chain would then be
 * shorter than the anchor's count, or the entry at the anchored position
 * would not match the anchored hash. A chain longer than the anchor is fine
 * (an append wrote its entry and then failed before moving the anchor).
 */
export interface ChainAnchor {
  count: number;
  headHash: string;
}

export function verifyChain(entries: DecisionEventRecord[], anchor?: ChainAnchor | null): ChainVerification {
  const problems: string[] = [];
  let incomplete = false;
  if (anchor) {
    if (entries.length < anchor.count) {
      problems.push(
        `chain has ${entries.length} entries but the head anchor records ${anchor.count} (newest entries deleted)`,
      );
    } else if (entries.length > anchor.count) {
      incomplete = true;
      problems.push(
        `chain has ${entries.length} entries but the head anchor covers only the first ${anchor.count} (${entries.length - anchor.count} newest entries are not covered by the anchor): verification incomplete`,
      );
    } else if (anchor.count > 0 && entries[anchor.count - 1]!.entryHash !== anchor.headHash) {
      problems.push(`entry ${anchor.count - 1} does not match the head anchor (chain rewritten or truncated and re-extended)`);
    }
  }
  let expectedPrev = GENESIS_HASH;
  let lastAt = '';
  entries.forEach((entry, i) => {
    if (entry.prevEntryHash !== expectedPrev) {
      problems.push(
        i === 0
          ? 'first entry does not chain from genesis (entries missing before it, or wrong order)'
          : `entry ${i} prevEntryHash does not match previous entryHash (gap, reorder, or tamper)`,
      );
    }
    const recomputed = computeEntryHash(
      {
        decisionId: entry.decisionId,
        at: entry.at,
        actorId: entry.actorId,
        action: entry.action,
        field: entry.field,
        summary: entry.summary,
        payload: entry.payload,
      },
      entry.prevEntryHash,
    );
    if (recomputed !== entry.entryHash) {
      problems.push(`entry ${i} content hash mismatch (record edited after the fact)`);
    }
    if (entry.at < lastAt) {
      problems.push(`entry ${i} timestamp ${entry.at} is earlier than the previous entry (reordered)`);
    }
    expectedPrev = entry.entryHash;
    lastAt = entry.at;
  });
  return { ok: problems.length === 0, problems, anchored: !!anchor, incomplete };
}
