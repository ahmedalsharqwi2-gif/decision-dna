import { decisionKey } from '../domain/keys';
import {
  ENTITY,
  type DecisionRecord,
  type DriftSignalRecord,
  type EvidenceRecord,
  type ReviewRecord,
} from '../domain/types';
import { reviewKey } from '../domain/keys';
import type { EntityStore } from '../storage/entity-store';

/**
 * Interactive evidence graph (section 4): builds the real node/edge model
 * from stored data. Never a static illustration: every node and edge below
 * comes from the entity store, and every external node carries the source
 * record reference the UI links to.
 */

export type GraphNodeKind =
  | 'decision'
  | 'jira-issue'
  | 'confluence-page'
  | 'assumption'
  | 'dependency'
  | 'signal'
  | 'review';

/** Drift health drives the visual indicator: healthy / potential / confirmed. */
export type GraphHealth = 'healthy' | 'potential' | 'confirmed' | 'neutral';

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  health: GraphHealth;
  /** Source record reference for navigation (Jira issue key, Confluence page id, ...). */
  sourceRef?: { type: 'jira-issue' | 'confluence-page' | 'decision'; id: string };
  detail?: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  kind: 'supports' | 'contradicts' | 'updates' | 'depends-on' | 'rests-on' | 'triggered' | 'reviews';
  label?: string;
}

export interface EvidenceGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

function signalHealth(kind: 'confirmed' | 'potential', state: string): GraphHealth {
  if (state === 'resolved' || state === 'dismissed') return 'neutral';
  return kind === 'confirmed' ? 'confirmed' : 'potential';
}

function decisionHealth(driftState: DecisionRecord['driftState']): GraphHealth {
  if (driftState === 'violated') return 'confirmed';
  if (driftState === 'flagged') return 'potential';
  return 'healthy';
}

/**
 * Full evidence graph for one decision: assumptions, dependencies, evidence
 * (supporting and contradicting), drift signals and review tasks.
 */
export async function buildDecisionGraph(
  store: EntityStore,
  projectKey: string,
  decisionId: string,
): Promise<EvidenceGraph> {
  const decision = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
  if (!decision) throw new Error(`Decision ${decisionId} not found in ${projectKey}`);

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const dNode = `decision:${decisionId}`;
  nodes.push({
    id: dNode,
    kind: 'decision',
    label: decision.title,
    health: decisionHealth(decision.driftState),
    sourceRef: { type: 'decision', id: decisionId },
    detail: `status ${decision.status} · risk ${decision.riskScore}`,
  });

  for (const a of decision.assumptions ?? []) {
    const id = `assumption:${decisionId}:${a.id}`;
    nodes.push({
      id,
      kind: 'assumption',
      label: a.statement,
      health: a.status === 'invalid' ? 'confirmed' : a.status === 'unchecked' ? 'potential' : 'healthy',
    });
    edges.push({ from: id, to: dNode, kind: 'rests-on' });
  }

  for (const dep of decision.dependencies ?? []) {
    if (dep.type === 'decision') {
      // Inter-decision dependency: node for the target decision if resolvable.
      const id = `decision:${dep.refId}`;
      nodes.push({ id, kind: 'decision', label: dep.note ?? `Decision ${dep.refId.slice(0, 8)}`, health: 'neutral', sourceRef: { type: 'decision', id: dep.refId }, detail: `importance ${dep.importance}` });
      edges.push({ from: dNode, to: id, kind: 'depends-on', label: dep.importance });
    } else {
      const id = `jira:${dep.refId}`;
      nodes.push({ id, kind: 'jira-issue', label: dep.refId, health: 'neutral', sourceRef: { type: 'jira-issue', id: dep.refId }, detail: dep.note });
      edges.push({ from: dNode, to: id, kind: 'depends-on', label: dep.importance });
    }
  }

  const evidenceRows = await store.queryByPartition<EvidenceRecord>(ENTITY.evidence, 'by-decision', decisionId);
  for (const row of evidenceRows) {
    const ev = row.value;
    const id = `${ev.type}:${ev.refId}`;
    if (!nodes.some((n) => n.id === id)) {
      nodes.push({
        id,
        kind: ev.type === 'confluence-page' ? 'confluence-page' : ev.type === 'jira-issue' ? 'jira-issue' : 'dependency',
        label: ev.snapshotSummary ?? ev.refId,
        health: 'neutral',
        sourceRef:
          ev.type === 'confluence-page'
            ? { type: 'confluence-page', id: ev.refId }
            : ev.type === 'jira-issue'
              ? { type: 'jira-issue', id: ev.refId }
              : undefined,
        detail: `criticality ${ev.criticality}`,
      });
    }
    edges.push({ from: id, to: dNode, kind: ev.relation, label: ev.criticality });
  }

  const signalRows = await store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', decisionId);
  for (const row of signalRows) {
    const signalId = row.key.split('#')[2]!;
    const sig = row.value;
    const id = `signal:${signalId}`;
    nodes.push({
      id,
      kind: 'signal',
      label: `${sig.ruleId}: ${sig.summary}`,
      health: signalHealth(sig.kind, sig.state),
      detail: `${sig.kind} · ${sig.severity} · ${sig.state}`,
    });
    edges.push({ from: id, to: dNode, kind: 'triggered', label: sig.severity });

    const review = await store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
    if (review) {
      const rid = `review:${signalId}`;
      nodes.push({
        id: rid,
        kind: 'review',
        label: review.jiraIssueKey ?? `review of ${sig.ruleId}`,
        health: review.state === 'closed' || review.state === 'dismissed' ? 'neutral' : 'potential',
        sourceRef: review.jiraIssueKey ? { type: 'jira-issue', id: review.jiraIssueKey } : undefined,
        detail: `state ${review.state}`,
      });
      edges.push({ from: rid, to: id, kind: 'reviews' });
    }
  }

  return { nodes, edges };
}

/**
 * Project-level graph: all decisions in the project with inter-decision
 * dependency edges and open signals, for the health overview. Evidence and
 * assumption nodes are intentionally left to the per-decision view.
 */
export async function buildProjectGraph(store: EntityStore, projectKey: string): Promise<EvidenceGraph> {
  const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', projectKey);
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  for (const row of rows) {
    const decisionId = row.key.split('#')[2]!;
    const d = row.value;
    const dNode = `decision:${decisionId}`;
    nodes.push({
      id: dNode,
      kind: 'decision',
      label: d.title,
      health: decisionHealth(d.driftState),
      sourceRef: { type: 'decision', id: decisionId },
      detail: `status ${d.status} · risk ${d.riskScore}`,
    });
    for (const dep of d.dependencies ?? []) {
      if (dep.type === 'decision') {
        edges.push({ from: dNode, to: `decision:${dep.refId}`, kind: 'depends-on', label: dep.importance });
      }
    }
    const signalRows = await store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', decisionId);
    for (const srow of signalRows) {
      const sig = srow.value;
      if (sig.state !== 'open' && sig.state !== 'under-review') continue;
      const signalId = srow.key.split('#')[2]!;
      const id = `signal:${signalId}`;
      nodes.push({ id, kind: 'signal', label: sig.ruleId, health: signalHealth(sig.kind, sig.state), detail: sig.summary });
      edges.push({ from: id, to: dNode, kind: 'triggered', label: sig.severity });
    }
  }
  return { nodes, edges };
}
