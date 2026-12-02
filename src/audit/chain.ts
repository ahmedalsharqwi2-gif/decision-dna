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
}

export function verifyChain(entries: DecisionEventRecord[]): ChainVerification {
  const problems: string[] = [];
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
  return { ok: problems.length === 0, problems };
}
