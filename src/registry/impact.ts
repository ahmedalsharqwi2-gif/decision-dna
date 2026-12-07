import { decisionKey } from '../domain/keys';
import { ENTITY, type DecisionRecord, type DecisionStatus, type DriftSignalRecord, type EvidenceRecord } from '../domain/types';
import type { EntityStore } from '../storage/entity-store';

/**
 * Downstream impact analysis (section 5).
 *
 * When a decision or its evidence changes, this computes which OTHER
 * decisions depend on it (directly and transitively), by which dependency
 * paths, and what their current recorded risk posture is. It reports only
 * what the stored graph supports: no inferred business impact, no guessed
 * revenue or customer effect. Cycle-safe: every traversal is visited-guarded.
 *
 * Access boundary: dependency edges can cross Jira projects, so the walk is
 * given the set of projects the calling user can browse. A dependent in any
 * other project is neither disclosed nor traversed through - a path that
 * leaves the caller's view stops there.
 */

export interface ImpactedDecision {
  decisionId: string;
  projectKey: string;
  title: string;
  status: DecisionStatus;
  driftState: DecisionRecord['driftState'];
  riskScore: number;
  openSignalCount: number;
  /** Dependency path from the source decision to this one, source first. */
  path: string[];
  /** Importance on the edge that first reaches this decision. */
  viaImportance: 'blocker' | 'critical' | 'normal';
}

export interface ImpactAnalysis {
  sourceDecisionId: string;
  sourceProjectKey: string;
  sourceTitle: string;
  direct: ImpactedDecision[];
  indirect: ImpactedDecision[];
  affectedProjects: string[];
  /** Evidence items on the source decision (context for what changed). */
  sourceEvidence: { type: string; refId: string; relation: string; criticality: string }[];
}

const ALL_STATUSES: DecisionStatus[] = ['proposed', 'approved', 'superseded', 'rejected'];

/** Loads every decision record with its id, across all projects. */
export async function loadAllDecisions(store: EntityStore): Promise<{ decisionId: string; projectKey: string; record: DecisionRecord }[]> {
  const out: { decisionId: string; projectKey: string; record: DecisionRecord }[] = [];
  const seen = new Set<string>();
  for (const status of ALL_STATUSES) {
    const rows = await store.queryByAttribute<DecisionRecord>(ENTITY.decision, 'status', status);
    for (const row of rows) {
      // decision#<projectKey>#<decisionId>
      const parts = row.key.split('#');
      const decisionId = parts[2]!;
      if (seen.has(decisionId)) continue;
      seen.add(decisionId);
      out.push({ decisionId, projectKey: parts[1]!, record: row.value });
    }
  }
  return out;
}

export async function analyzeImpact(store: EntityStore, projectKey: string, decisionId: string, allowedProjects?: Set<string>): Promise<ImpactAnalysis> {
  const source = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
  if (!source) throw new Error(`Decision ${decisionId} not found in ${projectKey}`);

  const all = await loadAllDecisions(store);
  // Reverse edges: depended-upon id -> [{ from id, importance }].
  const dependents = new Map<string, { from: string; importance: 'blocker' | 'critical' | 'normal' }[]>();
  for (const d of all) {
    for (const dep of d.record.dependencies ?? []) {
      if (dep.type !== 'decision') continue;
      const list = dependents.get(dep.refId) ?? [];
      list.push({ from: d.decisionId, importance: dep.importance });
      dependents.set(dep.refId, list);
    }
  }
  const byId = new Map(all.map((d) => [d.decisionId, d]));

  // BFS with path tracking; visited guard makes cycles safe.
  const visited = new Set<string>([decisionId]);
  const queue: { id: string; path: string[]; viaImportance: 'blocker' | 'critical' | 'normal'; depth: number }[] = [];
  for (const dep of dependents.get(decisionId) ?? []) {
    queue.push({ id: dep.from, path: [decisionId, dep.from], viaImportance: dep.importance, depth: 1 });
  }
  const direct: ImpactedDecision[] = [];
  const indirect: ImpactedDecision[] = [];

  while (queue.length > 0) {
    const { id, path, viaImportance, depth } = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const entry = byId.get(id);
    if (!entry) continue;
    // Outside the caller's projects: never disclosed, never traversed through.
    if (allowedProjects && !allowedProjects.has(entry.projectKey)) continue;
    const signalRows = await store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', id);
    const openSignalCount = signalRows.filter((r) => r.value.state === 'open' || r.value.state === 'under-review').length;
    const impacted: ImpactedDecision = {
      decisionId: id,
      projectKey: entry.projectKey,
      title: entry.record.title,
      status: entry.record.status,
      driftState: entry.record.driftState,
      riskScore: entry.record.riskScore,
      openSignalCount,
      path,
      viaImportance,
    };
    (depth === 1 ? direct : indirect).push(impacted);
    for (const dep of dependents.get(id) ?? []) {
      if (!visited.has(dep.from)) {
        queue.push({ id: dep.from, path: [...path, dep.from], viaImportance: dep.importance, depth: depth + 1 });
      }
    }
  }

  const evidenceRows = await store.queryByPartition<EvidenceRecord>(ENTITY.evidence, 'by-decision', decisionId);
  const affectedProjects = [...new Set([...direct, ...indirect].map((d) => d.projectKey))];

  return {
    sourceDecisionId: decisionId,
    sourceProjectKey: projectKey,
    sourceTitle: source.title,
    direct,
    indirect,
    affectedProjects,
    sourceEvidence: evidenceRows.map((r) => ({
      type: r.value.type,
      refId: r.value.refId,
      relation: r.value.relation,
      criticality: r.value.criticality,
    })),
  };
}
