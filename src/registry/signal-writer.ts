import { appendDecisionAudit } from '../audit/writer';
import { decisionKey, signalKey } from '../domain/keys';
import { ENTITY, type DecisionRecord, type DriftSignalRecord } from '../domain/types';
import type { Finding } from '../drift/rules';
import { computeRisk, riskBand, type RiskResult } from '../risk/model';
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
 *
 * Risk (section 7): every write recomputes the six-factor model and persists
 * BOTH the score and the full per-factor breakdown on the decision record,
 * so panels, pages and the Rovo agent can explain the score without
 * recomputation. A score change is itself audited (risk-recalculated), which
 * is what puts risk movement on the decision timeline (section 6).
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
      // Recompute re-reads the decision and all signals, so a concurrent dismissal is not overwritten with stale data.
      await this.recompute(projectKey, decisionId, now);
    }
    return { written, skippedDuplicates };
  }

  /**
   * Recomputes score, per-factor breakdown, band-driving state and drift state
   * from the decision's ACTIVE signals (open or under-review) only. Dismissed
   * and resolved signals stay in storage and in the audit chain but no longer
   * contribute. Idempotent and self-healing: safe to call after any signal
   * state change, and re-running it after a partial failure converges to the
   * same result. It re-reads the decision and signals at call time.
   */
  async recompute(projectKey: string, decisionId: string, now: string): Promise<{ changed: boolean; riskScore: number; driftState: DecisionRecord['driftState'] }> {
    const dKey = decisionKey(projectKey, decisionId);
    const decision = await this.store.get<DecisionRecord>(ENTITY.decision, dKey);
    if (!decision) throw new Error(`Decision ${decisionId} not found in ${projectKey}`);
    const rows = await this.store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', decisionId);
    const active = rows.map((r) => r.value).filter((v) => v.state === 'open' || v.state === 'under-review');
    const driftState: DecisionRecord['driftState'] = active.some((v) => v.kind === 'confirmed')
      ? 'violated'
      : active.some((v) => v.kind === 'potential')
        ? 'flagged'
        : 'clear';
    const risk = await this.computeRiskResult(decision, decisionId, now);
    const scoreChanged = risk.score !== decision.riskScore;
    const stateChanged = driftState !== decision.driftState;
    const factorsChanged = JSON.stringify(risk.factors) !== JSON.stringify(decision.riskFactors ?? []);
    if (scoreChanged) {
      await appendDecisionAudit(this.store, {
        decisionId,
        at: now,
        actorId: 'app',
        action: 'risk-recalculated',
        field: 'riskScore',
        summary: `Risk recalculated: ${decision.riskScore} -> ${risk.score} (${risk.band})`,
      });
    }
    const rank = { clear: 0, flagged: 1, violated: 2 } as const;
    // Raising is already audited as signal-raised; only a downgrade needs its own audit entry.
    if (stateChanged && rank[driftState] < rank[decision.driftState]) {
      await appendDecisionAudit(this.store, {
        decisionId,
        at: now,
        actorId: 'app',
        action: 'risk-recalculated',
        field: 'driftState',
        summary: `Drift state recalculated from active signals: ${decision.driftState} -> ${driftState}`,
      });
    }
    if (scoreChanged || stateChanged || factorsChanged) {
      await this.store.set(ENTITY.decision, dKey, { ...decision, riskScore: risk.score, riskFactors: risk.factors, driftState });
    }
    return { changed: scoreChanged || stateChanged || factorsChanged, riskScore: risk.score, driftState };
  }

  /**
   * Migration/backfill (section 16 advice): decisions written before the
   * risk model was persisted have a scalar score but no factor breakdown.
   * Recomputes from current open signals and persists score + factors,
   * auditing a risk-recalculated event when the score moves. Idempotent:
   * a decision whose breakdown is already current is left untouched.
   */
  async backfillRiskFactors(
    projectKey: string,
    decisionId: string,
    now: string,
  ): Promise<'unchanged' | 'backfilled'> {
    const dKey = decisionKey(projectKey, decisionId);
    const decision = await this.store.get<DecisionRecord>(ENTITY.decision, dKey);
    if (!decision) throw new Error(`Decision ${decisionId} not found in ${projectKey}`);
    if (decision.riskFactors && decision.riskFactors.length > 0) return 'unchanged';
    const risk = await this.computeRiskResult(decision, decisionId, now);
    if (risk.score !== decision.riskScore) {
      await appendDecisionAudit(this.store, {
        decisionId,
        at: now,
        actorId: 'app',
        action: 'risk-recalculated',
        field: 'riskScore',
        summary: `Risk recalculated: ${decision.riskScore} -> ${risk.score} (${risk.band})`,
      });
    }
    decision.riskScore = risk.score;
    decision.riskFactors = risk.factors;
    await this.store.set(ENTITY.decision, dKey, decision);
    return 'backfilled';
  }

  /**
   * Scores the decision from its open signals using the documented risk model.
   * Open confirmed signals drive the violations factor; the worst of their
   * severities stands in for contradicted-evidence criticality and change
   * severity. The per-factor breakdown is persisted on the decision.
   */
  private async computeRiskResult(decision: DecisionRecord, decisionId: string, now: string): Promise<RiskResult> {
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
    });
  }

  private async appendSignalAudit(decisionId: string, f: Finding, now: string): Promise<void> {
    await appendDecisionAudit(this.store, {
      decisionId,
      at: now,
      actorId: 'app',
      action: 'signal-raised',
      field: 'driftState',
      summary: `${f.kind} signal from ${f.ruleId}: ${f.summary}`,
    });
  }
}

// Re-export so existing imports of the band helper near the writer keep working.
export { riskBand };
