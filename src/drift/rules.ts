import { sha256Hex, stableStringify } from '../audit/chain';
import type { DecisionRecord, DriftConfig, EvidenceRecord, FindingKind, Severity } from '../domain/types';
import type { DriftEvent } from './events';

/**
 * The brief's seven drift rules, plus two extra potential-only rules.
 * Every rule is a pure function of its RuleContext: no I/O, no clock reads
 * (times come from the event or the caller's `now`), and no free-text
 * interpretation for confirmed findings.
 */

export interface RuleContext {
  decisionId: string;
  decision: DecisionRecord;
  evidence: EvidenceRecord[];
  event: DriftEvent;
  config: DriftConfig;
  now: string;
}

export interface Finding {
  ruleId: string;
  kind: FindingKind;
  severity: Severity;
  decisionId: string;
  summary: string;
  details: Record<string, unknown>;
  /** 0..1, mapped per rule; feeds the risk model's change-severity factor. */
  changeSeverity: number;
  /** Stable idempotency fingerprint: rule + decision + the minimal facts. */
  fingerprint: string;
}

export const RULE = {
  REOPEN: 'R-REOPEN',
  BLOCKED_DEP: 'R-BLOCKED-DEP',
  REMOVED_REQ: 'R-REMOVED-REQ',
  DEADLINE_CHANGE: 'R-DEADLINE-CHANGE',
  INVALID_ASSUMPTION: 'R-INVALID-ASSUMPTION',
  OVERDUE_REVIEW: 'R-OVERDUE-REVIEW',
  PAGE_EDIT: 'R-PAGE-EDIT',
  CONTRADICT_COMMENT: 'R-CONTRADICT-COMMENT',
  STALE: 'R-STALE',
} as const;

export type RuleFn = (ctx: RuleContext) => Finding[];

export function criticalityToSeverityNumber(c: Severity): number {
  return c === 'critical' ? 1 : c === 'high' ? 0.7 : c === 'medium' ? 0.4 : 0.2;
}

function fingerprint(ruleId: string, decisionId: string, facts: Record<string, unknown>): string {
  return sha256Hex(`${ruleId}|${decisionId}|${stableStringify(facts)}`).slice(0, 32);
}

function makeFinding(
  ctx: RuleContext,
  ruleId: string,
  kind: FindingKind,
  severity: Severity,
  summary: string,
  details: Record<string, unknown>,
  changeSeverity: number,
  fingerprintFacts: Record<string, unknown>,
): Finding {
  return {
    ruleId,
    kind,
    severity,
    decisionId: ctx.decisionId,
    summary,
    details,
    changeSeverity,
    fingerprint: fingerprint(ruleId, ctx.decisionId, fingerprintFacts),
  };
}

const isDone = (status: string, config: DriftConfig) => config.doneStatuses.includes(status);

/** R-REOPEN: linked evidence issue reopened after the decision was approved. Confirmed. */
export const ruleReopen: RuleFn = (ctx) => {
  const { decision, evidence, event, config } = ctx;
  if (decision.status !== 'approved' || event.kind !== 'issue-updated') return [];
  const statusChange = event.changelog.find((i) => i.field === 'status');
  if (!statusChange || !statusChange.from || !statusChange.to) return [];
  if (!isDone(statusChange.from, config) || isDone(statusChange.to, config)) return [];
  const ev = evidence.find((e) => e.type === 'jira-issue' && e.refId === event.issueKey);
  if (!ev) return [];
  return [
    makeFinding(
      ctx,
      RULE.REOPEN,
      'confirmed',
      ev.criticality,
      `Evidence issue ${event.issueKey} reopened (${statusChange.from} -> ${statusChange.to}) after the decision was approved`,
      { issueKey: event.issueKey, fromStatus: statusChange.from, toStatus: statusChange.to, evidenceCriticality: ev.criticality },
      criticalityToSeverityNumber(ev.criticality),
      { issueKey: event.issueKey, to: statusChange.to },
    ),
  ];
};

/** R-BLOCKED-DEP: a blocker/critical dependency issue becomes blocked. Confirmed. */
export const ruleBlockedDependency: RuleFn = (ctx) => {
  const { decision, event, config } = ctx;
  if (event.kind !== 'issue-updated') return [];
  const dep = decision.dependencies.find(
    (d) => d.type === 'jira-issue' && (d.importance === 'blocker' || d.importance === 'critical') && d.refId === event.issueKey,
  );
  if (!dep) return [];
  const flagged = event.changelog.some((i) => i.field === 'Flagged' && i.to != null && /impediment/i.test(i.to));
  const blockedLink = event.changelog.some((i) => i.field === 'Link' && i.to != null && /is blocked by/i.test(i.to));
  const statusChange = event.changelog.find((i) => i.field === 'status');
  const blockedStatus = statusChange?.to != null && config.blockedStatuses.includes(statusChange.to);
  if (!flagged && !blockedLink && !blockedStatus) return [];
  const cause = flagged ? 'flagged as impediment' : blockedLink ? 'gained a blocking link' : `moved to status ${statusChange?.to}`;
  return [
    makeFinding(
      ctx,
      RULE.BLOCKED_DEP,
      'confirmed',
      dep.importance === 'blocker' ? 'critical' : 'high',
      `${dep.importance} dependency ${event.issueKey} is blocked (${cause})`,
      { issueKey: event.issueKey, importance: dep.importance, cause },
      dep.importance === 'blocker' ? 1 : 0.7,
      { issueKey: event.issueKey, cause },
    ),
  ];
};

/** R-REMOVED-REQ: a requirement leaves the decision's scope. Confirmed. */
export const ruleRemovedRequirement: RuleFn = (ctx) => {
  const { decision, evidence, event } = ctx;
  if (event.kind === 'issue-deleted') {
    const ev = evidence.find((e) => e.type === 'jira-issue' && e.relation === 'supports' && e.refId === event.issueKey);
    if (!ev) return [];
    return [
      makeFinding(
        ctx,
        RULE.REMOVED_REQ,
        'confirmed',
        'high',
        `Requirement issue ${event.issueKey} was deleted while linked as supporting evidence`,
        { issueKey: event.issueKey, cause: 'deleted' },
        0.8,
        { issueKey: event.issueKey, cause: 'deleted' },
      ),
    ];
  }
  if (event.kind !== 'issue-updated') return [];
  const linked = evidence.some((e) => e.type === 'jira-issue' && e.refId === event.issueKey);
  if (!linked) return [];
  const out: Finding[] = [];
  for (const item of event.changelog) {
    // Jira changelog names the fixVersions field "Fix Version".
    if (item.field !== 'Fix Version' || !item.from) continue;
    for (const cond of decision.conditions) {
      if (cond.kind !== 'release-scope' || !cond.versionName) continue;
      if (item.from.includes(cond.versionName) && !(item.to ?? '').includes(cond.versionName)) {
        out.push(
          makeFinding(
            ctx,
            RULE.REMOVED_REQ,
            'confirmed',
            'high',
            `Requirement ${event.issueKey} removed from release ${cond.versionName}`,
            { issueKey: event.issueKey, version: cond.versionName, cause: 'fixVersion-removed' },
            0.8,
            { issueKey: event.issueKey, version: cond.versionName },
          ),
        );
      }
    }
  }
  return out;
};

/** R-DEADLINE-CHANGE: the release tied to the decision changes releaseDate. Confirmed. */
export const ruleDeadlineChange: RuleFn = (ctx) => {
  const { decision, event } = ctx;
  const snapshots =
    event.kind === 'version-updated' ? [event.version] : event.kind === 'sweep' ? event.versions : [];
  const out: Finding[] = [];
  for (const cond of decision.conditions) {
    if (cond.kind !== 'release-scope' || !cond.versionId) continue;
    const snap = snapshots.find((v) => v.id === cond.versionId);
    if (!snap) continue;
    const recorded = cond.releaseDate ?? null;
    const current = snap.releaseDate ?? null;
    if (recorded === current) continue;
    out.push(
      makeFinding(
        ctx,
        RULE.DEADLINE_CHANGE,
        'confirmed',
        'medium',
        `Release ${snap.name} deadline changed (${recorded ?? 'unset'} -> ${current ?? 'unset'})`,
        { versionId: snap.id, versionName: snap.name, fromReleaseDate: recorded, toReleaseDate: current },
        0.6,
        { versionId: snap.id, to: current },
      ),
    );
  }
  return out;
};

/**
 * R-INVALID-ASSUMPTION: a recorded assumption is contradicted.
 * Confirmed when the assumption carries a structured expectation and the
 * referenced field changes away from it; potential when only the assumption's
 * source page is edited (text needs human judgment).
 */
export const ruleInvalidAssumption: RuleFn = (ctx) => {
  const { decision, event } = ctx;
  const out: Finding[] = [];
  for (const a of decision.assumptions) {
    if (a.status === 'invalid') continue;
    if (event.kind === 'issue-updated' && a.evidenceRef === event.issueKey && a.expected) {
      const change = event.changelog.find((i) => i.field === a.expected!.field);
      if (change && (change.to ?? null) !== a.expected.value) {
        out.push(
          makeFinding(
            ctx,
            RULE.INVALID_ASSUMPTION,
            'confirmed',
            'high',
            `Assumption invalidated: "${a.statement}" (${a.expected.field} became ${change.to ?? 'unset'}, expected ${a.expected.value})`,
            { assumptionId: a.id, issueKey: event.issueKey, field: a.expected.field, from: change.from, to: change.to, expected: a.expected.value },
            0.7,
            { assumptionId: a.id, to: change.to ?? null },
          ),
        );
      }
    }
    if (event.kind === 'page-updated' && a.evidenceRef === event.pageId) {
      if (!decision.decidedAt || Date.parse(event.at) > Date.parse(decision.decidedAt)) {
        out.push(
          makeFinding(
            ctx,
            RULE.INVALID_ASSUMPTION,
            'potential',
            'medium',
            `Source page of assumption "${a.statement}" edited after the decision; needs human review`,
            { assumptionId: a.id, pageId: event.pageId },
            0.4,
            { assumptionId: a.id, pageId: event.pageId, at: event.at },
          ),
        );
      }
    }
  }
  return out;
};

/** R-OVERDUE-REVIEW: mandatory review deadline passed while approved. Confirmed, time-based. */
export const ruleOverdueReview: RuleFn = (ctx) => {
  const { decision, now } = ctx;
  if (decision.status !== 'approved' || !decision.reviewDeadline) return [];
  if (Date.parse(decision.reviewDeadline) >= Date.parse(now)) return [];
  return [
    makeFinding(
      ctx,
      RULE.OVERDUE_REVIEW,
      'confirmed',
      'medium',
      `Mandatory review overdue since ${decision.reviewDeadline}`,
      { reviewDeadline: decision.reviewDeadline, lastReviewDate: decision.lastReviewDate ?? null, now },
      0.4,
      { reviewDeadline: decision.reviewDeadline },
    ),
  ];
};

/** R-PAGE-EDIT: decision source page edited after the decision was recorded. Potential. */
export const rulePageEdit: RuleFn = (ctx) => {
  const { decision, event } = ctx;
  if (!decision.sourcePageId || event.kind !== 'page-updated' || event.pageId !== decision.sourcePageId) return [];
  if (decision.decidedAt && Date.parse(event.at) <= Date.parse(decision.decidedAt)) return [];
  return [
    makeFinding(
      ctx,
      RULE.PAGE_EDIT,
      'potential',
      'low',
      `Decision source page ${event.pageId} edited after the decision was recorded`,
      { pageId: event.pageId, at: event.at },
      0.2,
      { pageId: event.pageId, at: event.at },
    ),
  ];
};

/** R-CONTRADICT-COMMENT (extra): comment heuristics on a linked issue. Potential only. */
export const ruleContradictingComment: RuleFn = (ctx) => {
  const { decision, evidence, event, config } = ctx;
  if (event.kind !== 'issue-commented') return [];
  const linked = evidence.some((e) => e.type === 'jira-issue' && e.refId === event.issueKey);
  if (!linked) return [];
  const body = event.body.toLowerCase();
  const matched = config.contradictionPatterns.filter((p) => body.includes(p.toLowerCase()));
  if (matched.length === 0) return [];
  return [
    makeFinding(
      ctx,
      RULE.CONTRADICT_COMMENT,
      'potential',
      'medium',
      `Comment on linked issue ${event.issueKey} may contradict the decision (matched: ${matched.join(', ')})`,
      { issueKey: event.issueKey, commentId: event.commentId, matchedPatterns: matched },
      0.4,
      { issueKey: event.issueKey, commentId: event.commentId },
    ),
  ];
};

/** R-STALE (extra): approved decision with no evidence refresh within staleDays. Potential only. */
export const ruleStale: RuleFn = (ctx) => {
  const { decision, evidence, event, config, now } = ctx;
  if (event.kind !== 'sweep' || decision.status !== 'approved') return [];
  const newest = evidence.reduce<string | null>((acc, e) => (acc === null || e.capturedAt > acc ? e.capturedAt : acc), null);
  const reference = newest ?? decision.decidedAt ?? decision.createdAt;
  const ageDays = (Date.parse(now) - Date.parse(reference)) / 86_400_000;
  if (ageDays < config.staleDays) return [];
  return [
    makeFinding(
      ctx,
      RULE.STALE,
      'potential',
      'low',
      `No evidence refresh in ${Math.floor(ageDays)} days (threshold ${config.staleDays})`,
      { reference, now, ageDays: Math.floor(ageDays) },
      0.2,
      { reference, threshold: config.staleDays },
    ),
  ];
};

/** The brief's seven rules, in evaluation order. */
export const BRIEF_RULES: RuleFn[] = [
  ruleReopen,
  ruleBlockedDependency,
  ruleRemovedRequirement,
  ruleDeadlineChange,
  ruleInvalidAssumption,
  ruleOverdueReview,
  rulePageEdit,
];

/** Extra potential-only rules beyond the brief's seven. */
export const EXTRA_RULES: RuleFn[] = [ruleContradictingComment, ruleStale];

export const ALL_RULES: RuleFn[] = [...BRIEF_RULES, ...EXTRA_RULES];
