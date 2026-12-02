/**
 * DecisionDNA domain types.
 *
 * These types mirror the Forge custom entities declared in manifest.yml
 * (app.storage.entities). Entity and attribute names follow the Atlassian
 * limits: entity names match [_a-z0-9:-.], attribute names match
 * [_A-Za-z][_0-9A-Za-z]* (max 30 chars).
 *
 * Storage constraint honored throughout: Custom Entity Store string
 * attributes must be non-empty. Optional string fields are OMITTED from the
 * stored object when unset, never written as "".
 */

import type { RiskFactorBreakdown } from '../risk/model';

export type DecisionStatus = 'proposed' | 'approved' | 'superseded' | 'rejected';
export type DriftState = 'clear' | 'flagged' | 'violated';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type FindingKind = 'confirmed' | 'potential';

export interface Condition {
  text: string;
  /**
   * release-scope: the decision is tied to a Jira version (release).
   * no-open-issues: the listed issues must stay in a done status.
   * other: free-form, never machine-checked (potential rules only).
   */
  kind?: 'release-scope' | 'no-open-issues' | 'other';
  issueKeys?: string[];
  versionId?: string;
  versionName?: string;
  /** Release date recorded when the condition was registered or last verified. */
  releaseDate?: string | null;
}

export interface Assumption {
  id: string;
  statement: string;
  /** Jira issue key or Confluence page id this assumption rests on. */
  evidenceRef?: string;
  /** Structured expectation enabling deterministic validation. */
  expected?: { field: string; value: string };
  status: 'valid' | 'invalid' | 'unchecked';
}

export interface DecisionDependency {
  type: 'jira-issue' | 'decision';
  /** Issue key, or the target decision's uuid when type is 'decision'. */
  refId: string;
  importance: 'blocker' | 'critical' | 'normal';
  note?: string;
}

export interface ExpectedOutcome {
  statement: string;
  metric?: string;
  dueDate?: string;
}

export interface DecisionRecord {
  title: string;
  description: string;
  status: DecisionStatus;
  ownerId: string;
  approverIds?: string[];
  createdAt: string;
  decidedAt?: string;
  lastReviewDate?: string;
  reviewDeadline?: string;
  projectKey: string;
  sourcePageId?: string;
  conditions: Condition[];
  assumptions: Assumption[];
  dependencies: DecisionDependency[];
  expectedOutcomes: ExpectedOutcome[];
  riskScore: number;
  /**
   * Persisted per-factor breakdown from the last risk computation
   * (section 7: factor weights, values, contributions, explanations).
   * Recomputed on every signal write; never hand-edited.
   */
  riskFactors?: RiskFactorBreakdown[];
  driftState: DriftState;
}

export type EvidenceType =
  | 'jira-issue'
  | 'confluence-page'
  | 'comment'
  | 'version'
  | 'assumption'
  | 'dependency';

export type EvidenceRelation = 'supports' | 'contradicts' | 'updates';

export interface EvidenceRecord {
  decisionId: string;
  /** Denormalized so issue events can route to the owning decision's project. */
  projectKey: string;
  type: EvidenceType;
  /** Issue key, page id, comment id, or version id. */
  refId: string;
  relation: EvidenceRelation;
  criticality: Severity;
  capturedAt: string;
  contentHash?: string;
  /** State summary at link time; powers the before/after comparison view. */
  snapshotSummary?: string;
  snapshotAt?: string;
}

export type SignalState = 'open' | 'under-review' | 'resolved' | 'dismissed';

export interface DriftSignalRecord {
  decisionId: string;
  ruleId: string;
  severity: Severity;
  kind: FindingKind;
  state: SignalState;
  detectedAt: string;
  summary: string;
  /** KVS key holding extended details, or "none". */
  detailsRef: string;
}

export type ReviewState = 'awaiting-manager' | 'open' | 'dismissed' | 'closed';

/** Who a review is routed to: the project's managers, or the configured fallback reviewers. */
export type ApprovalRoute = 'manager' | 'fallback';

export interface ReviewRecord {
  signalId: string;
  jiraIssueKey?: string;
  state: ReviewState;
  createdAt: string;
  /** accountId that requested approval. */
  requestedBy?: string;
  /** Routing chosen at request time from the per-project manager list. */
  routedTo?: ApprovalRoute;
  approvedBy?: string;
  approvedAt?: string;
  closedAt?: string;
  verdict?: Record<string, unknown>;
  dismissReason?: string;
}

export type AuditAction =
  | 'created'
  | 'updated'
  | 'status-change'
  | 'assumption-updated'
  | 'review-requested'
  | 'review-approved'
  | 'alert-dismissed'
  | 'verdict-recorded'
  | 'signal-raised'
  | 'risk-recalculated'
  | 'superseded';

export interface AuditRecordInput {
  decisionId: string;
  at: string;
  /** Atlassian accountId, or "app" for system writes. */
  actorId: string;
  action: AuditAction;
  /** Changed field, or "-" for whole-record actions. Never empty. */
  field: string;
  summary: string;
  /**
   * Optional structured payload. Used to carry the pre-mutation decision
   * snapshot on update/supersede entries, which is how historical versions
   * are preserved inside the tamper-evident chain.
   */
  payload?: Record<string, unknown>;
}

export interface DecisionEventRecord extends AuditRecordInput {
  prevEntryHash: string;
  entryHash: string;
}

export interface DriftConfig {
  /** Project keys the app watches (sweep and event routing scope). */
  watchedProjects: string[];
  /** Status names treated as "done" for reopen detection. */
  doneStatuses: string[];
  /** Status names treated as "blocked" for dependency blocking. */
  blockedStatuses: string[];
  /** Authorized manager accountIds per project key. */
  managersByProject: Record<string, string[]>;
  /**
   * Global fallback reviewer accountIds, used ONLY for projects with no
   * configured managers. Explicitly configured: the app does not enumerate
   * site admins (that lookup needs scopes we deliberately do not request).
   */
  fallbackReviewerIds: string[];
  /** Days without evidence refresh before R-STALE fires (potential). */
  staleDays: number;
  /** Comment substrings that raise a potential contradiction item. */
  contradictionPatterns: string[];
}

/**
 * Optimistic operation lock (section 12). Written with FAIL_IF_EXISTS before
 * a non-atomic multi-step operation (Jira issue creation on confirm) so
 * concurrent invocations cannot duplicate side effects. `payload.issueKey`
 * records a created-but-not-yet-persisted Jira issue for orphan recovery.
 */
export interface OpLockRecord {
  name: string;
  createdAt: string;
  payload?: Record<string, unknown>;
}

export const ENTITY = {
  decision: 'decision',
  evidence: 'evidence',
  driftSignal: 'drift-signal',
  review: 'review',
  decisionEvent: 'decision-event',
  opLock: 'op-lock',
} as const;
