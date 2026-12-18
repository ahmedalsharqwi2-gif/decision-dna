/**
 * Storage key builders.
 *
 * Key constraints verified against the Custom Entity Store docs:
 * - regex /^(?!\s+$)[a-zA-Z0-9:._\s-#]+$/
 * - max 500 characters
 * Keys are lexicographically ordered by the store, so timestamped audit keys
 * (ISO-8601 UTC) sort chronologically within a decision partition.
 */

const KEY_RE = /^(?!\s+$)[a-zA-Z0-9:._\s-#]+$/;
const MAX_KEY_LEN = 500;

export function assertValidKey(key: string): void {
  if (key.length === 0 || key.length > MAX_KEY_LEN || !KEY_RE.test(key)) {
    throw new Error(`Invalid storage key: ${JSON.stringify(key)}`);
  }
}

export function decisionKey(projectKey: string, decisionId: string): string {
  const k = `decision#${projectKey}#${decisionId}`;
  assertValidKey(k);
  return k;
}

export function evidenceKey(decisionId: string, evidenceId: string): string {
  const k = `evidence#${decisionId}#${evidenceId}`;
  assertValidKey(k);
  return k;
}

export function signalKey(decisionId: string, fingerprint: string): string {
  const k = `signal#${decisionId}#${fingerprint}`;
  assertValidKey(k);
  return k;
}

export function reviewKey(signalId: string): string {
  const k = `review#${signalId}`;
  assertValidKey(k);
  return k;
}

export function decisionEventKey(decisionId: string, at: string, seq: number): string {
  const k = `devent#${decisionId}#${at}#${String(seq).padStart(6, '0')}`;
  assertValidKey(k);
  return k;
}

export function configKey(name: string): string {
  const k = `config#${name}`;
  assertValidKey(k);
  return k;
}

export function processedEventKey(eventId: string): string {
  const k = `event#${eventId}`;
  assertValidKey(k);
  return k;
}

export function cursorKey(name: string): string {
  const k = `cursor#${name}`;
  assertValidKey(k);
  return k;
}

export function opLockKey(name: string, id: string): string {
  const k = `lock#${name}#${id}`;
  assertValidKey(k);
  return k;
}

/** Out-of-chain audit head anchor, stored in the existing op-lock entity (no manifest change). */
export function auditHeadKey(decisionId: string): string {
  return opLockKey('audit-head', decisionId);
}

/**
 * Write-once anchor claim for one entry count. Written with FAIL_IF_EXISTS and
 * never overwritten, so a slow writer that lost a race cannot lower the head:
 * the claim for a higher count stays present even if a stale pointer is written.
 */
export function auditHeadClaimKey(decisionId: string, count: number): string {
  return opLockKey('audit-head-count', `${decisionId}#${String(count).padStart(10, '0')}`);
}

/**
 * Write-once sequence claim for one audit entry. Written with FAIL_IF_EXISTS
 * BEFORE the entry itself, so a sequence number is owned by exactly one writer
 * regardless of the timestamp that writer happens to carry. The entry key still
 * embeds the timestamp, so existing chains keep their ordering, but uniqueness
 * no longer depends on it.
 */
export function auditSeqClaimKey(decisionId: string, seq: number): string {
  return opLockKey('audit-seq', `${decisionId}#${String(seq).padStart(10, '0')}`);
}

/** Custom Entity Store string attributes must be non-empty. */
export function assertNoEmptyStrings(value: unknown, path = 'value'): void {
  if (typeof value === 'string') {
    if (value.trim().length === 0) {
      throw new Error(`Empty string attribute at ${path}; omit optional fields instead`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoEmptyStrings(v, `${path}[${i}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) assertNoEmptyStrings(v, `${path}.${k}`);
    }
  }
}
