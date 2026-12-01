import { appendAudit } from '../audit/chain';
import { decisionEventKey, decisionKey, signalKey } from '../domain/keys';
import { ENTITY, type DecisionEventRecord, type DecisionRecord, type DriftSignalRecord } from '../domain/types';
import type { Finding } from '../drift/rules';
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

    if (written.length > 0) {
      await this.store.set(ENTITY.decision, dKey, decision);
    }
    return { written, skippedDuplicates };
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
