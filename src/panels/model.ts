import type {
  ApprovalRoute,
  DecisionRecord,
  DriftSignalRecord,
  ReviewState,
  Severity,
} from '../domain/types';
import { riskBand } from '../risk/model';

/**
 * Pure view-model builder for the Jira issue panel. No I/O: the resolver
 * (src/panels/resolver.ts) gathers the records, this shapes what the UI
 * renders, and the tests pin the shaping.
 */

export interface PanelSignalRow {
  signalId: string;
  ruleId: string;
  severity: Severity;
  kind: 'confirmed' | 'potential';
  state: DriftSignalRecord['state'];
  summary: string;
  detectedAt: string;
  reviewState: ReviewState | 'none';
}

export interface PanelDecisionSection {
  decisionId: string;
  title: string;
  status: DecisionRecord['status'];
  driftState: DecisionRecord['driftState'];
  riskScore: number;
  /** Aggregate band over the 0-100 score; distinct from signal severity. */
  riskBand: 'low' | 'moderate' | 'high' | 'critical';
  /** Persisted per-factor breakdown, empty until the first evaluation. */
  riskFactors: { name: string; weight: number; value: number; contribution: number; explanation: string }[];
  /** UI hint only: red | yellow | green. */
  tone: 'red' | 'yellow' | 'green';
  rows: PanelSignalRow[];
}

export interface PanelModel {
  issueKey: string;
  projectKey: string;
  /** True when this issue is not linked to any decision. */
  empty: boolean;
  /** True when the viewing user may run approval actions. */
  actorCanAct: boolean;
  /** Where approval requests for this project go, or null when undecided. */
  routedTo: ApprovalRoute | null;
  sections: PanelDecisionSection[];
}

export interface PanelDecisionInput {
  decisionId: string;
  decision: DecisionRecord;
  signals: { signalId: string; signal: DriftSignalRecord; reviewState: ReviewState | 'none' }[];
}

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const DRIFT_RANK: Record<DecisionRecord['driftState'], number> = { violated: 0, flagged: 1, clear: 2 };

export function buildIssuePanelModel(input: {
  issueKey: string;
  projectKey: string;
  decisions: PanelDecisionInput[];
  actorCanAct: boolean;
  routedTo: ApprovalRoute | null;
}): PanelModel {
  const sections: PanelDecisionSection[] = input.decisions.map(({ decisionId, decision, signals }) => ({
    decisionId,
    title: decision.title,
    status: decision.status,
    driftState: decision.driftState,
    riskScore: decision.riskScore,
    riskBand: riskBand(decision.riskScore),
    riskFactors: decision.riskFactors ?? [],
    tone: decision.driftState === 'violated' ? 'red' : decision.driftState === 'flagged' ? 'yellow' : 'green',
    rows: signals
      .map(({ signalId, signal, reviewState }) => ({
        signalId,
        ruleId: signal.ruleId,
        severity: signal.severity,
        kind: signal.kind,
        state: signal.state,
        summary: signal.summary,
        detectedAt: signal.detectedAt,
        reviewState,
      }))
      .sort((a, b) =>
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
        || b.detectedAt.localeCompare(a.detectedAt),
      ),
  }));
  sections.sort((a, b) =>
    DRIFT_RANK[a.driftState] - DRIFT_RANK[b.driftState]
    || b.riskScore - a.riskScore
    || a.title.localeCompare(b.title),
  );
  return {
    issueKey: input.issueKey,
    projectKey: input.projectKey,
    empty: sections.length === 0,
    actorCanAct: input.actorCanAct,
    routedTo: input.routedTo,
    sections,
  };
}
