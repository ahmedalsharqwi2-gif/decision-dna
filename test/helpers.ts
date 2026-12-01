import type { DecisionRecord, EvidenceRecord } from '../src/domain/types';
import { DEFAULT_CONFIG } from '../src/domain/config';
import type { DriftConfig } from '../src/domain/types';
import type { RuleContext } from '../src/drift/rules';
import type { DriftEvent } from '../src/drift/events';

export const NOW = '2026-12-10T12:00:00.000Z';
export const DECISION_ID = 'd-101';
export const PROJECT = 'PROJ';

export function baseDecision(overrides: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    title: 'Approve v2.4 release',
    description: 'Ship the 2.4 release to production',
    status: 'approved',
    ownerId: 'acct-owner',
    createdAt: '2026-11-01T09:00:00.000Z',
    decidedAt: '2026-11-20T09:00:00.000Z',
    lastReviewDate: '2026-11-20T09:00:00.000Z',
    projectKey: PROJECT,
    conditions: [],
    assumptions: [],
    dependencies: [],
    expectedOutcomes: [],
    riskScore: 0,
    driftState: 'clear',
    ...overrides,
  };
}

export function baseEvidence(overrides: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    decisionId: DECISION_ID,
    projectKey: PROJECT,
    type: 'jira-issue',
    refId: 'SEC-42',
    relation: 'supports',
    criticality: 'critical',
    capturedAt: '2026-11-20T09:00:00.000Z',
    ...overrides,
  };
}

export function ctx(overrides: Partial<RuleContext> = {}): RuleContext {
  return {
    decisionId: DECISION_ID,
    decision: baseDecision(),
    evidence: [baseEvidence()],
    event: { kind: 'sweep', at: NOW, versions: [] },
    config: { ...DEFAULT_CONFIG, watchedProjects: [PROJECT] } as DriftConfig,
    now: NOW,
    ...overrides,
  };
}

export function issueUpdated(issueKey: string, changelog: { field: string; from: string | null; to: string | null }[]): DriftEvent {
  return { kind: 'issue-updated', issueKey, at: NOW, changelog };
}
