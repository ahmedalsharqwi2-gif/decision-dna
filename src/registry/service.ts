import { randomUUID } from 'node:crypto';
import { appendAudit, verifyChain, type ChainVerification } from '../audit/chain';
import { assertNoEmptyStrings, decisionEventKey, decisionKey, evidenceKey } from '../domain/keys';
import {
  ENTITY,
  type Assumption,
  type AuditRecordInput,
  type DecisionEventRecord,
  type DecisionRecord,
  type EvidenceRecord,
} from '../domain/types';
import type { EntityStore } from '../storage/entity-store';

/**
 * Registry service: every mutation to a decision appends to its hash-chained
 * audit history. Audit entries are written before the mutation itself so a
 * crash never produces an unaudited change.
 */
export class RegistryService {
  constructor(private readonly store: EntityStore) {}

  async createDecision(
    projectKey: string,
    input: Omit<DecisionRecord, 'createdAt' | 'riskScore' | 'driftState'>,
    actorId: string,
    now: string,
  ): Promise<{ decisionId: string; key: string }> {
    const decisionId = randomUUID();
    const record: DecisionRecord = { ...input, createdAt: now, riskScore: 0, driftState: 'clear' };
    assertNoEmptyStrings(record, 'decision');
    await this.appendAuditEntry(decisionId, {
      decisionId,
      at: now,
      actorId,
      action: 'created',
      field: '-',
      summary: `Decision "${record.title}" registered in project ${projectKey}`,
    });
    const key = decisionKey(projectKey, decisionId);
    await this.store.set(ENTITY.decision, key, record);
    return { decisionId, key };
  }

  async getDecision(projectKey: string, decisionId: string): Promise<DecisionRecord | null> {
    return this.store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
  }

  async linkEvidence(
    projectKey: string,
    decisionId: string,
    evidence: Omit<EvidenceRecord, 'decisionId'>,
    actorId: string,
    now: string,
  ): Promise<string> {
    const decision = await this.getDecision(projectKey, decisionId);
    if (!decision) throw new Error(`Decision ${decisionId} not found in ${projectKey}`);
    const evidenceId = randomUUID();
    const record: EvidenceRecord = { ...evidence, decisionId };
    assertNoEmptyStrings(record, 'evidence');
    await this.appendAuditEntry(decisionId, {
      decisionId,
      at: now,
      actorId,
      action: 'updated',
      field: 'evidence',
      summary: `Linked ${evidence.type} ${evidence.refId} as ${evidence.relation} evidence`,
    });
    await this.store.set(ENTITY.evidence, evidenceKey(decisionId, evidenceId), record);
    return evidenceId;
  }

  async updateAssumptions(
    projectKey: string,
    decisionId: string,
    assumptions: Assumption[],
    actorId: string,
    now: string,
  ): Promise<void> {
    const decision = await this.getDecision(projectKey, decisionId);
    if (!decision) throw new Error(`Decision ${decisionId} not found in ${projectKey}`);
    await this.appendAuditEntry(decisionId, {
      decisionId,
      at: now,
      actorId,
      action: 'assumption-updated',
      field: 'assumptions',
      summary: `Assumptions updated (${decision.assumptions.length} -> ${assumptions.length})`,
    });
    const updated: DecisionRecord = { ...decision, assumptions };
    assertNoEmptyStrings(updated, 'decision');
    await this.store.set(ENTITY.decision, decisionKey(projectKey, decisionId), updated);
  }

  async getAuditChain(decisionId: string): Promise<DecisionEventRecord[]> {
    const rows = await this.store.queryByPartition<DecisionEventRecord>(ENTITY.decisionEvent, 'by-decision', decisionId);
    // Keys embed ISO timestamps + sequence, so key order is chronological.
    return rows.map((r) => r.value);
  }

  async verifyAuditChain(decisionId: string): Promise<ChainVerification> {
    return verifyChain(await this.getAuditChain(decisionId));
  }

  private async appendAuditEntry(decisionId: string, record: AuditRecordInput): Promise<void> {
    const chain = await this.getAuditChain(decisionId);
    const prev = chain.length > 0 ? chain[chain.length - 1]! : null;
    const entry = appendAudit(prev, record);
    // Sequence guards against two entries sharing one timestamp.
    const key = decisionEventKey(decisionId, record.at, chain.length);
    await this.store.set(ENTITY.decisionEvent, key, entry, { failIfExists: true });
  }
}
