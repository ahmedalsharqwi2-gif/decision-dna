import { randomUUID } from 'node:crypto';
import { verifyChain, type ChainVerification } from '../audit/chain';
import { appendDecisionAudit, readAnchor } from '../audit/writer';
import { assertNoEmptyStrings, decisionKey, evidenceKey } from '../domain/keys';
import {
  ENTITY,
  type Assumption,
  type AuditRecordInput,
  type DecisionEventRecord,
  type DecisionRecord,
  type DecisionStatus,
  type DriftConfig,
  type EvidenceRecord,
} from '../domain/types';
import type { EntityStore } from '../storage/entity-store';
import { assertCanModifyDecision } from './authz';
import { assertAcyclic } from './dependencies';

export type RegistryConfigProvider = () => Promise<DriftConfig> | DriftConfig;

/**
 * Fields an authorized user may change through updateDecision. Risk score,
 * risk factors, drift state and creation time are system-owned and can never
 * be patched directly.
 */
export interface DecisionPatch {
  title?: string;
  description?: string;
  status?: DecisionStatus;
  ownerId?: string;
  approverIds?: string[];
  conditions?: DecisionRecord['conditions'];
  assumptions?: Assumption[];
  dependencies?: DecisionRecord['dependencies'];
  expectedOutcomes?: DecisionRecord['expectedOutcomes'];
  reviewDeadline?: string;
  sourcePageId?: string;
  decidedAt?: string;
  lastReviewDate?: string;
}

/** Allowed status transitions; rejected and superseded are terminal. */
const STATUS_TRANSITIONS: Record<DecisionStatus, DecisionStatus[]> = {
  proposed: ['approved', 'rejected'],
  approved: ['superseded'],
  rejected: [],
  superseded: [],
};

/**
 * Registry service: every mutation to a decision appends to its hash-chained
 * audit history. Audit entries are written before the mutation itself so a
 * crash never produces an unaudited change.
 *
 * Historical versions (section 3): the first audit entry of every update or
 * supersede carries the full pre-mutation record in its payload, so prior
 * versions are preserved inside the tamper-evident chain and are never
 * silently overwritten.
 *
 * Authorization (section 3/11): when constructed with a config provider,
 * update and supersede enforce registry authz (owner, approver, or
 * authorized project reviewer) server-side. Production resolvers always
 * pass the provider; the no-provider form exists for pure unit tests.
 */
export class RegistryService {
  constructor(
    private readonly store: EntityStore,
    private readonly getConfig?: RegistryConfigProvider,
  ) {}

  async createDecision(
    projectKey: string,
    input: Omit<DecisionRecord, 'createdAt' | 'riskScore' | 'riskFactors' | 'driftState'>,
    actorId: string,
    now: string,
  ): Promise<{ decisionId: string; key: string }> {
    const decisionId = randomUUID();
    const record: DecisionRecord = { ...input, createdAt: now, riskScore: 0, driftState: 'clear' };
    assertNoEmptyStrings(record, 'decision');
    await appendDecisionAudit(this.store, {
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

  /**
   * Apply a field patch to a decision. Each changed field gets its own audit
   * entry; the first entry carries the pre-mutation snapshot. Status changes
   * follow STATUS_TRANSITIONS; dependency changes are cycle-checked.
   */
  async updateDecision(
    projectKey: string,
    decisionId: string,
    patch: DecisionPatch,
    actorId: string,
    now: string,
  ): Promise<DecisionRecord> {
    const decision = await this.getDecision(projectKey, decisionId);
    if (!decision) throw new Error(`Decision ${decisionId} not found in ${projectKey}`);
    if (this.getConfig) {
      assertCanModifyDecision(await this.getConfig(), projectKey, decision, actorId);
    }

    if (patch.status && patch.status !== decision.status) {
      const allowed = STATUS_TRANSITIONS[decision.status];
      if (!allowed.includes(patch.status)) {
        throw new Error(
          `Invalid status transition ${decision.status} -> ${patch.status}; allowed: ${allowed.join(', ') || 'none (terminal)'}`,
        );
      }
    }
    if (patch.dependencies) {
      await this.assertDependenciesAcyclic(projectKey, decisionId, patch.dependencies);
    }

    const updated: DecisionRecord = { ...decision };
    const changedFields: string[] = [];
    const decisionView = decision as unknown as Record<string, unknown>;
    const updatedView = updated as unknown as Record<string, unknown>;
    for (const [field, value] of Object.entries(patch) as [keyof DecisionPatch, unknown][]) {
      if (value === undefined) continue;
      if (JSON.stringify(decisionView[field]) === JSON.stringify(value)) continue;
      updatedView[field] = value;
      changedFields.push(field);
    }
    if (changedFields.length === 0) return decision;

    let snapshotted = false;
    for (const field of changedFields) {
      const entry: AuditRecordInput = {
        decisionId,
        at: now,
        actorId,
        action: field === 'status' ? 'status-change' : 'updated',
        field,
        summary: `Updated ${field} on decision "${decision.title}"`,
      };
      if (!snapshotted) {
        entry.payload = { snapshot: decision };
        snapshotted = true;
      }
      await appendDecisionAudit(this.store, entry);
    }

    assertNoEmptyStrings(updated, 'decision');
    await this.store.set(ENTITY.decision, decisionKey(projectKey, decisionId), updated);
    return updated;
  }

  /**
   * Supersede a decision with its replacement: creates the new decision,
   * then marks the old one superseded with an audited, snapshotted entry
   * that names the successor.
   */
  async supersedeDecision(
    projectKey: string,
    oldDecisionId: string,
    input: Omit<DecisionRecord, 'createdAt' | 'riskScore' | 'riskFactors' | 'driftState'>,
    actorId: string,
    now: string,
  ): Promise<{ supersededId: string; newDecisionId: string }> {
    const old = await this.getDecision(projectKey, oldDecisionId);
    if (!old) throw new Error(`Decision ${oldDecisionId} not found in ${projectKey}`);
    if (this.getConfig) {
      assertCanModifyDecision(await this.getConfig(), projectKey, old, actorId);
    }
    if (old.status !== 'approved' && old.status !== 'proposed') {
      throw new Error(`Decision ${oldDecisionId} is ${old.status}; only proposed or approved decisions can be superseded`);
    }

    const { decisionId: newDecisionId } = await this.createDecision(projectKey, input, actorId, now);
    await appendDecisionAudit(this.store, {
      decisionId: newDecisionId,
      at: now,
      actorId,
      action: 'updated',
      field: '-',
      summary: `This decision supersedes decision ${oldDecisionId}`,
    });
    await appendDecisionAudit(this.store, {
      decisionId: oldDecisionId,
      at: now,
      actorId,
      action: 'superseded',
      field: 'status',
      summary: `Superseded by decision ${newDecisionId}`,
      payload: { snapshot: old },
    });
    const superseded: DecisionRecord = { ...old, status: 'superseded' };
    await this.store.set(ENTITY.decision, decisionKey(projectKey, oldDecisionId), superseded);
    return { supersededId: oldDecisionId, newDecisionId };
  }

  /**
   * Historical versions of a decision, oldest first, reconstructed from the
   * snapshots carried by update/supersede audit entries.
   */
  async getVersionHistory(
    decisionId: string,
  ): Promise<{ at: string; actorId: string; summary: string; snapshot: DecisionRecord }[]> {
    const chain = await this.getAuditChain(decisionId);
    const versions: { at: string; actorId: string; summary: string; snapshot: DecisionRecord }[] = [];
    for (const entry of chain) {
      const snapshot = entry.payload?.snapshot as DecisionRecord | undefined;
      if (snapshot) {
        versions.push({ at: entry.at, actorId: entry.actorId, summary: entry.summary, snapshot });
      }
    }
    return versions;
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
    await appendDecisionAudit(this.store, {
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
    await appendDecisionAudit(this.store, {
      decisionId,
      at: now,
      actorId,
      action: 'assumption-updated',
      field: 'assumptions',
      summary: `Assumptions updated (${decision.assumptions.length} -> ${assumptions.length})`,
      payload: { snapshot: decision },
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
    return verifyChain(await this.getAuditChain(decisionId), await readAnchor(this.store, decisionId));
  }

  private async assertDependenciesAcyclic(
    projectKey: string,
    decisionId: string,
    dependencies: DecisionRecord['dependencies'],
  ): Promise<void> {
    const rows = await this.store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', projectKey);
    const edges = new Map<string, string[]>();
    for (const row of rows) {
      const id = row.key.split('#')[2]!;
      edges.set(id, row.value.dependencies.filter((d) => d.type === 'decision').map((d) => d.refId));
    }
    edges.set(decisionId, dependencies.filter((d) => d.type === 'decision').map((d) => d.refId));
    assertAcyclic(decisionId, edges);
  }
}
