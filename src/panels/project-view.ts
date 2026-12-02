import { ENTITY, type DecisionRecord, type DriftSignalRecord } from '../domain/types';
import { riskBand, type RiskBand } from '../risk/model';
import type { EntityStore } from '../storage/entity-store';

/**
 * Project-level read view: every decision in a project with its signal
 * counts. Used by the issue panel's "All decisions in this project" list.
 * Talks only to the EntityStore abstraction, so it is unit-testable.
 */

export interface ProjectDecisionRow {
  decisionId: string;
  projectKey: string;
  title: string;
  status: DecisionRecord['status'];
  driftState: DecisionRecord['driftState'];
  riskScore: number;
  riskBand: RiskBand;
  openSignals: number;
  totalSignals: number;
}

const DRIFT_RANK: Record<DecisionRecord['driftState'], number> = { violated: 0, flagged: 1, clear: 2 };

export async function listProjectDecisions(
  store: EntityStore,
  projectKey: string,
): Promise<ProjectDecisionRow[]> {
  const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', projectKey);
  const out: ProjectDecisionRow[] = [];
  for (const row of rows) {
    const decisionId = row.key.split('#')[2]!;
    const signals = await store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', decisionId);
    const openSignals = signals.filter((s) => s.value.state === 'open' || s.value.state === 'under-review').length;
    out.push({
      decisionId,
      projectKey,
      title: row.value.title,
      status: row.value.status,
      driftState: row.value.driftState,
      riskScore: row.value.riskScore,
      riskBand: riskBand(row.value.riskScore),
      openSignals,
      totalSignals: signals.length,
    });
  }
  out.sort((a, b) =>
    DRIFT_RANK[a.driftState] - DRIFT_RANK[b.driftState]
    || b.riskScore - a.riskScore
    || a.title.localeCompare(b.title),
  );
  return out;
}
