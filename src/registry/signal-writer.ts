import { appendAudit } from '../audit/chain';
import { decisionEventKey, decisionKey, signalKey } from '../domain/keys';
import { ENTITY, type DecisionEventRecord, type DecisionRecord, type DriftSignalRecord } from '../domain/types';
import type { Finding } from '../drift/rules';
import { computeRisk } from '../risk/model';
import type { EntityStore } from '../storage/entity-store';

export interface WriteOutcome {
  written: Finding[];
  skippedDuplicates: Finding[];
}

/**
 * Persists engine findings as drift signals. Idempotent: the signal key embeds
 * the finding fingerprint, written with FAIL_IF_EXISTS, so duplicate events
 * (Atlassian documents occasional duplicate invocations) never double-raise.
 *
 * Confirmed findings move the decision to `violated` and append to the audit
 * chain. Potential findings only move `clear` -> `flagged`. Nothing here
 * creates Jira issues: that requires the manager-approval step.
 */
export class SignalWriter {
  constructor(private readonly store: EntityStore) {}

  async writeFindings(
    projectKey: string,
    decisionId: string,
    findings: Finding[],
    now: string,
  ): Promise<WriteOutcome> {
    const written: Finding[] = [];
    const skippedDuplicates: Finding[] = [];
    const dKey = decisionKey(projectKey, decisionId);
    const decision = await this.store.get<DecisionRecord>(ENTITY.decision, dKey);
    if (!decision) throw new Error(`Decision ${decisionId} not found in ${projectKey}`);

    for (const f of findings) {
      const sKey = signalKey(decisionId, f.fingerprint);
      const signal: DriftSignalRecord = {
        decisionId,
        ruleId: f.ruleId,
        severity: f.severity,
        kind: f.kind,
        state: 'open',
        detectedAt: now,
        summary: f.summary,
        detailsRef: 'none',
      };
      const result = await this.store.set(ENTITY.driftSignal, sKey, signal, { failIfExists: true });
      if (result === 'skipped') {
        skippedDuplicates.push(f);
        continue;
      }
      written.push(f);

      if (f.kind === 'confirmed' && decision.driftState !== 'violated') {
        decision.driftState = 'violated';
      } else if (f.kind === 'potential' && decision.driftState === 'clear') {
        decision.driftState = 'flagged';
      }

      await this.appendSignalAudit(decisionId, f, now);
    }

    if (written.length > 0 || skippedDuplicates.length > 0) {
      // Also runs for duplicates so decisions scored before this model was wired in self-heal.
      const risk = await this.recomputeRisk(decision, decisionId, now);
      if (written.length > 0 || risk !== decision.riskScore) {
        decision.riskScore = risk;
        await this.store.set(ENTITY.decision, dKey, decision);
      }
    }
    return { written, skippedDuplicates };
  }

  /**
   * Scores the decision from its open signals using the documented risk model.
   * Open confirmed signals drive the violations factor; the worst of their
   * severities stands in for contradicted-evidence criticality and change
   * severity. The per-factor breakdown is recomputable from the same inputs.
   */
  private async recomputeRisk(decision: DecisionRecord, decisionId: string, now: string): Promise<number> {
    const rows = await this.store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', decisionId);
    const open = rows.map((r) => r.value).filter((v) => v.state === 'open' || v.state === 'under-review');
    const confirmed = open.filter((v) => v.kind === 'confirmed');
    const order = ['low', 'medium', 'high', 'critical'] as const;
    const sevValue = { low: 0.2, medium: 0.4, high: 0.7, critical: 1 } as const;
    let worst: (typeof order)[number] | undefined;
    for (const v of confirmed) {
      if (!worst || order.indexOf(v.severity) > order.indexOf(worst)) worst = v.severity;
    }
    const depRank = { normal: 0, critical: 1, blocker: 2 } as const;
    let worstDep: 'blocker' | 'critical' | 'normal' | undefined;
    if (confirmed.some((v) => /DEP|BLOCK/.test(v.ruleId))) {
      for (const d of decision.dependencies ?? []) {
        if (!worstDep || depRank[d.importance] > depRank[worstDep]) worstDep = d.importance;
      }
    }
    return computeRisk({
      openConfirmedViolations: confirmed.length,
      worstContradictedEvidenceCriticality: worst,
      worstAffectedDependencyImportance: worstDep,
      changeSeverity: worst ? sevValue[worst] : 0,
      decidedAt: decision.decidedAt,
      reviewDeadline: decision.reviewDeadline,
      now,
    }).score;
  }

  private async appendSignalAudit(decisionId: string, f: Finding, now: string): Promise<void> {
    const rows = await this.store.queryByPartition<DecisionEventRecord>(ENTITY.decisionEvent, 'by-decision', decisionId);
    const prev = rows.length > 0 ? rows[rows.length - 1]!.value : null;
    const entry = appendAudit(prev, {
      decisionId,
      at: now,
      actorId: 'app',
      action: 'signal-raised',
      field: 'driftState',
      summary: `${f.kind} signal from ${f.ruleId}: ${f.summary}`,
    });
    await this.store.set(ENTITY.decisionEvent, decisionEventKey(decisionId, now, rows.length), entry, { failIfExists: true });
  }
}
