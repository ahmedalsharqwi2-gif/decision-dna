import { decisionKey, reviewKey } from '../domain/keys';
import {
  ENTITY,
  type DecisionRecord,
  type DriftSignalRecord,
  type EvidenceRecord,
  type ReviewRecord,
} from '../domain/types';
import { loadAllDecisions } from '../registry/impact';
import { buildTimeline } from '../registry/timeline';
import { analyzeImpact } from '../registry/impact';
import { riskBand } from '../risk/model';
import type { EntityStore } from '../storage/entity-store';

/**
 * DecisionDNA Analyst — read-only action implementations (section 10).
 *
 * Pure over the EntityStore abstraction, so every action is unit-tested
 * without a site. These functions NEVER mutate anything; there is no write
 * path in this module at all, which is the structural enforcement of the
 * agent's read-only mandate (the deterministic engine remains the sole
 * source of confirmed drift; the agent only reads what it stored).
 *
 * Every result carries `citations`: typed references to the underlying
 * Jira / Confluence / DecisionDNA records. The Forge-facing wrapper
 * (src/forge/rovo-handlers.ts) turns them into URLs for the installed site.
 */

export interface Citation {
  type: 'jira-issue' | 'confluence-page' | 'decision';
  id: string;
  label: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  citations: Citation[];
  data: Record<string, unknown>;
}

/**
 * Judges and users ask by issue key ("EO-2") or title, not by uuid. Resolve a
 * reference to a decision id inside one project: exact id first, then a linked
 * Jira issue key (evidence refId), then an exact case-insensitive title.
 * Read-only; returns the input unchanged when nothing matches so the caller
 * reports the usual not-found error.
 */
export class AmbiguousDecisionRef extends Error {
  constructor(public ref: string, public candidates: string[]) {
    super(`"${ref}" matches ${candidates.length} decisions (${candidates.join(', ')}); ask again with the decision id`);
  }
}

export async function resolveDecisionRef(store: EntityStore, projectKey: string, ref: string): Promise<string> {
  const direct = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, ref));
  if (direct) return ref;
  const wanted = ref.trim().toLowerCase();
  const inProject = (await loadAllDecisions(store)).filter((d) => d.projectKey === projectKey);
  const byIssue: string[] = [];
  for (const d of inProject) {
    const rows = await store.queryByPartition<EvidenceRecord>(ENTITY.evidence, 'by-decision', d.decisionId);
    if (rows.some((r) => r.value.type === 'jira-issue' && String(r.value.refId).toLowerCase() === wanted)) byIssue.push(d.decisionId);
  }
  if (byIssue.length === 1) return byIssue[0]!;
  if (byIssue.length > 1) throw new AmbiguousDecisionRef(ref, byIssue);
  const byTitle = inProject.filter((d) => d.record.title.trim().toLowerCase() === wanted).map((d) => d.decisionId);
  if (byTitle.length === 1) return byTitle[0]!;
  if (byTitle.length > 1) throw new AmbiguousDecisionRef(ref, byTitle);
  // A model often passes a shortened title ("PAY rollout approved" for
  // "Demo decision: PAY rollout approved (SYNTHETIC)"). Accept a unique
  // substring match; several matches stay ambiguous and are refused.
  if (wanted.length >= 4) {
    const bySubstring = inProject.filter((d) => d.record.title.toLowerCase().includes(wanted)).map((d) => d.decisionId);
    if (bySubstring.length === 1) return bySubstring[0]!;
    if (bySubstring.length > 1) throw new AmbiguousDecisionRef(ref, bySubstring);
  }
  return ref;
}

function signalIdFromKey(key: string): string {
  return key.split('#')[2]!;
}

async function decisionSignals(store: EntityStore, decisionId: string) {
  const rows = await store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', decisionId);
  return rows.map((r) => ({ signalId: signalIdFromKey(r.key), ...r.value }));
}

function decisionCitation(projectKey: string, decisionId: string, title: string): Citation {
  return { type: 'decision', id: `${projectKey}/${decisionId}`, label: title };
}

function evidenceCitation(ev: EvidenceRecord): Citation | null {
  if (ev.type === 'jira-issue') return { type: 'jira-issue', id: ev.refId, label: ev.refId };
  if (ev.type === 'confluence-page') return { type: 'confluence-page', id: ev.refId, label: ev.snapshotSummary ?? `page ${ev.refId}` };
  return null;
}

export async function getDecisionDetails(
  store: EntityStore,
  projectKey: string,
  decisionRef: string,
): Promise<ActionResult> {
  const decisionId = await resolveDecisionRef(store, projectKey, decisionRef);
  const decision = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
  if (!decision) return { ok: false, error: `Decision ${decisionId} not found in project ${projectKey}`, citations: [], data: {} };
  const evidenceRows = await store.queryByPartition<EvidenceRecord>(ENTITY.evidence, 'by-decision', decisionId);
  const signals = await decisionSignals(store, decisionId);
  const citations = [decisionCitation(projectKey, decisionId, decision.title)];
  for (const ev of evidenceRows) {
    const c = evidenceCitation(ev.value);
    if (c) citations.push(c);
  }
  return {
    ok: true,
    citations,
    data: {
      title: decision.title,
      description: decision.description,
      status: decision.status,
      ownerId: decision.ownerId,
      approverIds: decision.approverIds ?? [],
      createdAt: decision.createdAt,
      decidedAt: decision.decidedAt ?? null,
      reviewDeadline: decision.reviewDeadline ?? null,
      driftState: decision.driftState,
      riskScore: decision.riskScore,
      riskBand: riskBand(decision.riskScore),
      assumptions: decision.assumptions,
      dependencies: decision.dependencies,
      conditions: decision.conditions,
      expectedOutcomes: decision.expectedOutcomes,
      evidence: evidenceRows.map((r) => ({
        type: r.value.type, refId: r.value.refId, relation: r.value.relation, criticality: r.value.criticality,
      })),
      signals: signals.map((s) => ({ signalId: s.signalId, ruleId: s.ruleId, kind: s.kind, severity: s.severity, state: s.state, summary: s.summary })),
    },
  };
}

export async function getDriftSignals(
  store: EntityStore,
  projectKey: string,
  decisionRef?: string,
): Promise<ActionResult> {
  if (decisionRef) {
    const decisionId = await resolveDecisionRef(store, projectKey, decisionRef);
    const signals = await decisionSignals(store, decisionId);
    return {
      ok: true,
      citations: [],
      data: { signals },
    };
  }
  const decisions = (await loadAllDecisions(store)).filter((d) => d.projectKey === projectKey);
  const out: Record<string, unknown>[] = [];
  const citations: Citation[] = [];
  for (const d of decisions) {
    const signals = (await decisionSignals(store, d.decisionId)).filter(
      (s) => s.state === 'open' || s.state === 'under-review',
    );
    for (const s of signals) {
      out.push({
        decisionId: d.decisionId, decisionTitle: d.record.title, signalId: s.signalId,
        ruleId: s.ruleId, kind: s.kind, severity: s.severity, state: s.state, summary: s.summary, detectedAt: s.detectedAt,
      });
    }
    if (signals.length > 0) citations.push(decisionCitation(projectKey, d.decisionId, d.record.title));
  }
  return { ok: true, citations, data: { openSignals: out } };
}

export async function getRiskBreakdown(
  store: EntityStore,
  projectKey: string,
  decisionRef: string,
): Promise<ActionResult> {
  const decisionId = await resolveDecisionRef(store, projectKey, decisionRef);
  const decision = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
  if (!decision) return { ok: false, error: `Decision ${decisionId} not found in project ${projectKey}`, citations: [], data: {} };
  const band = riskBand(decision.riskScore);
  return {
    ok: true,
    citations: [decisionCitation(projectKey, decisionId, decision.title)],
    data: {
      score: decision.riskScore,
      band,
      factors: decision.riskFactors ?? [],
      factorsPersisted: Array.isArray(decision.riskFactors),
      scoreMeaning:
        'This is a weighted 0-100 exposure score, not a probability. The band summarizes the aggregate score; ' +
        'a single signal can have CRITICAL severity while the aggregate band is lower - severity describes the worst signal, the band the whole decision.',
    },
  };
}

export async function getDecisionTimeline(store: EntityStore, projectKey: string, decisionRef: string): Promise<ActionResult> {
  const decisionId = await resolveDecisionRef(store, projectKey, decisionRef);
  const events = await buildTimeline(store, projectKey, decisionId);
  if (events.length === 0) return { ok: false, error: `Decision ${decisionId} not found in project ${projectKey}`, citations: [], data: {} };
  const citations: Citation[] = [];
  for (const e of events) {
    if (e.sourceRef && !citations.some((c) => c.id === e.sourceRef!.id)) {
      citations.push({ type: e.sourceRef.type, id: e.sourceRef.id, label: e.sourceRef.id });
    }
  }
  return { ok: true, citations, data: { events } };
}

export async function getImpactedDecisions(store: EntityStore, projectKey: string, decisionRef: string, allowedProjects?: Set<string>): Promise<ActionResult> {
  const decisionId = await resolveDecisionRef(store, projectKey, decisionRef);
  try {
    const impact = await analyzeImpact(store, projectKey, decisionId, allowedProjects);
    const citations = [decisionCitation(projectKey, decisionId, impact.sourceTitle)];
    for (const d of [...impact.direct, ...impact.indirect]) {
      citations.push(decisionCitation(d.projectKey, d.decisionId, d.title));
    }
    return { ok: true, citations, data: { ...impact } };
  } catch (e) {
    return { ok: false, error: (e as Error).message, citations: [], data: {} };
  }
}

export async function getDecisionsForReview(store: EntityStore, projectKey?: string, allowedProjects?: Set<string>): Promise<ActionResult> {
  let decisions = await loadAllDecisions(store);
  if (projectKey) decisions = decisions.filter((d) => d.projectKey === projectKey);
  // Without a project scope the caller sees only their own projects; the
  // filter runs before the loop so citations cannot carry a hidden project.
  else if (allowedProjects) decisions = decisions.filter((d) => allowedProjects.has(d.projectKey));
  const needingReview: Record<string, unknown>[] = [];
  const citations: Citation[] = [];
  for (const d of decisions) {
    const signals = (await decisionSignals(store, d.decisionId)).filter(
      (s) => s.state === 'open' || s.state === 'under-review',
    );
    if (signals.length === 0) continue;
    const reviews: Record<string, unknown>[] = [];
    for (const s of signals) {
      const review = await store.get<ReviewRecord>(ENTITY.review, reviewKey(s.signalId));
      reviews.push({
        signalId: s.signalId,
        ruleId: s.ruleId,
        kind: s.kind,
        severity: s.severity,
        state: s.state,
        reviewState: review?.state ?? 'none',
        jiraIssueKey: review?.jiraIssueKey ?? null,
      });
      if (review?.jiraIssueKey) citations.push({ type: 'jira-issue', id: review.jiraIssueKey, label: review.jiraIssueKey });
    }
    needingReview.push({
      decisionId: d.decisionId,
      projectKey: d.projectKey,
      title: d.record.title,
      driftState: d.record.driftState,
      riskScore: d.record.riskScore,
      riskBand: riskBand(d.record.riskScore),
      ownerId: d.record.ownerId,
      signals: reviews,
    });
    citations.push(decisionCitation(d.projectKey, d.decisionId, d.record.title));
  }
  // Most urgent first: violated before flagged, then by risk score.
  needingReview.sort((a, b) => {
    const av = a.driftState === 'violated' ? 1 : 0;
    const bv = b.driftState === 'violated' ? 1 : 0;
    return bv - av || (b.riskScore as number) - (a.riskScore as number);
  });
  return { ok: true, citations, data: { decisionsRequiringReview: needingReview } };
}

export async function getOwnerQuestions(store: EntityStore, projectKey: string, decisionRef: string): Promise<ActionResult> {
  const decisionId = await resolveDecisionRef(store, projectKey, decisionRef);
  const decision = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
  if (!decision) return { ok: false, error: `Decision ${decisionId} not found in project ${projectKey}`, citations: [], data: {} };
  const signals = await decisionSignals(store, decisionId);
  const open = signals.filter((s) => s.state === 'open' || s.state === 'under-review');
  const questions: string[] = [];
  for (const s of open) {
    questions.push(`Signal ${s.ruleId} (${s.kind}, ${s.severity}): ${s.summary} - is the decision still valid given this change?`);
  }
  for (const a of decision.assumptions ?? []) {
    if (a.status === 'unchecked') questions.push(`Assumption "${a.statement}" has never been verified - can you confirm it still holds?`);
    if (a.status === 'invalid') questions.push(`Assumption "${a.statement}" is contradicted - does the decision need to change?`);
  }
  if (decision.reviewDeadline) {
    questions.push(`The recorded review deadline is ${decision.reviewDeadline} - has this review been scheduled?`);
  }
  if (questions.length === 0) {
    questions.push('No open signals or unverified assumptions. Confirm the evidence links are still current.');
  }
  return {
    ok: true,
    citations: [decisionCitation(projectKey, decisionId, decision.title)],
    data: { decisionTitle: decision.title, ownerId: decision.ownerId, questions },
  };
}
