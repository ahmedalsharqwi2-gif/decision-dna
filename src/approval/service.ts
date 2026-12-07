import { SignalWriter } from '../registry/signal-writer';
import { appendDecisionAudit } from '../audit/writer';
import { assertNoEmptyStrings, decisionKey, opLockKey, reviewKey, signalKey } from '../domain/keys';
import {
  ENTITY,
  type ApprovalRoute,
  type Assumption,
  type AuditAction,
  type DecisionRecord,
  type DriftConfig,
  type DriftSignalRecord,
  type OpLockRecord,
  type ReviewRecord,
} from '../domain/types';
import type { EntityStore } from '../storage/entity-store';
import { isAuthorizedReviewer, routeForProject, type Routing } from './authz';
import { buildReviewIssuePayload, type ReviewIssueCreator, type ReviewIssueFinder } from './issue-creator';

/**
 * Manager-approval workflow (Tier 2).
 *
 * The brief's hard rules, enforced here:
 * - Only an authorized reviewer (per-project manager; site admin ONLY as
 *   fallback when the project has no managers) can confirm, dismiss, or
 *   update assumptions.
 * - A Jira review issue is created ONLY after manager confirm, and it is
 *   created asApp (the injected creator; production uses
 *   createReviewIssueAsApp). Nothing else in the codebase creates issues.
 * - The app never silently approves or resolves anything; every transition
 *   is actor-initiated and written to the audit chain BEFORE the mutation.
 *
 * Signal states: open -> under-review -> (resolved | dismissed).
 * Review states: awaiting-manager -> open -> closed, or -> dismissed.
 */

export class AuthorizationError extends Error {}
export class StateTransitionError extends Error {}

export type ConfigProvider = () => Promise<DriftConfig> | DriftConfig;

export interface ActorContext {
  /** accountId of the person performing the action. */
  actorId: string;
  now: string;
}

export class ApprovalService {
  constructor(
    private readonly store: EntityStore,
    private readonly getConfig: ConfigProvider,
  ) {}

  /** Ask for approval of a drift signal. Idempotent per signal. */
  async requestApproval(
    projectKey: string,
    decisionId: string,
    signalId: string,
    ctx: ActorContext,
  ): Promise<{ review: ReviewRecord; routing: Routing; created: boolean }> {
    const config = await this.getConfig();
    // Bind the decision to the caller's project before touching any signal or review.
    await this.loadDecision(projectKey, decisionId);
    const signal = await this.loadSignal(decisionId, signalId);
    if (signal.state !== 'open' && signal.state !== 'under-review') {
      throw new StateTransitionError(`Signal ${signalId} is ${signal.state}; approval can only be requested for an open signal`);
    }
    const existing = await this.store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
    if (existing) {
      if (existing.state === 'awaiting-manager') {
        const routing = routeForProject(config, projectKey);
        return { review: existing, routing, created: false };
      }
      throw new StateTransitionError(`Signal ${signalId} already has a ${existing.state} review`);
    }
    const routing = routeForProject(config, projectKey);
    if (routing.recipientIds.length === 0) {
      throw new StateTransitionError(
        `No managers configured for project ${projectKey} and no fallback reviewers configured; cannot route approval`,
      );
    }
    const review: ReviewRecord = {
      signalId,
      state: 'awaiting-manager',
      createdAt: ctx.now,
      requestedBy: ctx.actorId,
      routedTo: routing.route,
    };
    assertNoEmptyStrings(review, 'review');
    await this.appendAudit(decisionId, ctx, 'review-requested', 'driftState',
      `Approval requested for signal ${signalId}, routed to ${routing.route} (${routing.recipientIds.length} recipient(s))`);
    await this.store.set(ENTITY.review, reviewKey(signalId), review, { failIfExists: true });
    await this.saveSignal(decisionId, signalId, { ...signal, state: 'under-review' });
    return { review, routing, created: true };
  }

  /**
   * Manager confirm. This is the ONLY path that creates a Jira review issue,
   * and it does so asApp through the injected creator.
   *
   * Concurrency (section 12): confirm acquires a FAIL_IF_EXISTS operation
   * lock before calling Jira, because the review-state check alone cannot
   * stop two overlapping confirms from both passing it and each creating an
   * issue. The lock records the created issueKey, so a crash after issue
   * creation but before state persistence is recoverable: the next confirm
   * adopts the orphaned issue instead of creating a duplicate. A lock older
   * than LOCK_STALE_MS without an issueKey is treated as abandoned and
   * reclaimed.
   */
  async confirm(
    projectKey: string,
    decisionId: string,
    signalId: string,
    ctx: ActorContext,
    createIssue: ReviewIssueCreator,
    findExisting?: ReviewIssueFinder,
  ): Promise<{ review: ReviewRecord; issueKey: string }> {
    await this.assertAuthorized(projectKey, ctx);
    const review = await this.loadReview(signalId);
    if (review.state !== 'awaiting-manager') {
      throw new StateTransitionError(`Review for signal ${signalId} is ${review.state}; only an awaiting-manager review can be confirmed`);
    }
    const soleSelf = await this.assertNotSelfApproval(projectKey, review, ctx);
    const decision = await this.loadDecision(projectKey, decisionId);
    const signal = await this.loadSignal(decisionId, signalId);

    const lockKey = opLockKey('confirm', signalId);
    let issueKey: string | undefined;
    const existingLock = await this.store.get<OpLockRecord>(ENTITY.opLock, lockKey);
    if (existingLock) {
      const orphanIssueKey = typeof existingLock.payload?.issueKey === 'string' ? existingLock.payload.issueKey : undefined;
      const lockAgeMs = Date.parse(ctx.now) - Date.parse(existingLock.createdAt);
      if (orphanIssueKey) {
        // Orphan recovery: the Jira issue exists but the review state was
        // never persisted. Adopt it; do NOT create a second issue.
        issueKey = orphanIssueKey;
      } else if (lockAgeMs < CONFIRM_LOCK_STALE_MS) {
        throw new StateTransitionError(`Confirmation for signal ${signalId} is already in progress`);
      } else {
        // Stale, issueless lock: abandoned by a crashed invocation. Reclaim it.
        await this.store.delete(ENTITY.opLock, lockKey);
      }
    }

    if (!issueKey) {
      const acquired = await this.store.set(
        ENTITY.opLock,
        lockKey,
        { name: 'confirm', createdAt: ctx.now },
        { failIfExists: true },
      );
      if (acquired === 'skipped') {
        throw new StateTransitionError(`Confirmation for signal ${signalId} is already in progress`);
      }
      try {
        // Interrupted-confirm recovery: a previous attempt may have created the
        // issue and crashed before recording its key. Adopt it instead of creating
        // a second one. A failed search must not block a normal confirm.
        if (findExisting) {
          try {
            issueKey = await findExisting(projectKey, signalId);
          } catch {
            issueKey = undefined;
          }
        }
        if (!issueKey) ({ issueKey } = await createIssue(buildReviewIssuePayload({
          projectKey,
          decisionId,
          decisionTitle: decision.title,
          ruleId: signal.ruleId,
          severity: signal.severity,
          signalSummary: signal.summary,
          riskScore: decision.riskScore,
          confirmedBy: ctx.actorId,
          signalId,
        })));
      } catch (err) {
        // Jira failed before any issue existed: release the lock so a retry works.
        await this.store.delete(ENTITY.opLock, lockKey);
        throw err;
      }
      // Record the issueKey in the lock BEFORE persisting state, so a crash
      // here leaves a recoverable orphan instead of an invisible duplicate.
      await this.store.set(ENTITY.opLock, lockKey, { name: 'confirm', createdAt: ctx.now, payload: { issueKey } });
    }

    const updated: ReviewRecord = {
      ...review,
      state: 'open',
      approvedBy: ctx.actorId,
      approvedAt: ctx.now,
      jiraIssueKey: issueKey,
    };
    await this.appendAudit(decisionId, ctx, 'review-approved', 'driftState',
      `Signal ${signalId} confirmed by manager${soleSelf ? ' (requester is the sole authorized reviewer)' : ''}; Jira review issue ${issueKey} created by the app`);
    await this.store.set(ENTITY.review, reviewKey(signalId), updated);
    await this.store.delete(ENTITY.opLock, lockKey);
    return { review: updated, issueKey };
  }

  /** Manager dismiss with a mandatory recorded reason. */
  async dismiss(
    projectKey: string,
    decisionId: string,
    signalId: string,
    reason: string,
    ctx: ActorContext,
  ): Promise<ReviewRecord> {
    await this.assertAuthorized(projectKey, ctx);
    await this.loadDecision(projectKey, decisionId);
    if (!reason || reason.trim().length === 0) {
      throw new StateTransitionError('A dismissal reason is required');
    }
    const review = await this.loadReview(signalId);
    if (review.state !== 'awaiting-manager' && review.state !== 'open') {
      throw new StateTransitionError(`Review for signal ${signalId} is ${review.state}; nothing to dismiss`);
    }
    await this.assertNotSelfApproval(projectKey, review, ctx);
    const signal = await this.loadSignal(decisionId, signalId);
    const updated: ReviewRecord = { ...review, state: 'dismissed', dismissReason: reason, closedAt: ctx.now };
    assertNoEmptyStrings(updated, 'review');
    await this.appendAudit(decisionId, ctx, 'alert-dismissed', 'driftState',
      `Signal ${signalId} dismissed by ${review.routedTo ?? 'reviewer'}: ${reason}`);
    await this.store.set(ENTITY.review, reviewKey(signalId), updated);
    await this.saveSignal(decisionId, signalId, { ...signal, state: 'dismissed' });
    await new SignalWriter(this.store).recompute(projectKey, decisionId, ctx.now);
    return updated;
  }

  /**
   * Resolve a signal by updating the decision's assumptions. The assumption
   * update itself is audited by the same chain (action assumption-updated),
   * then the verdict is recorded and the signal resolved.
   */
  async resolveByAssumptionUpdate(
    projectKey: string,
    decisionId: string,
    signalId: string,
    assumptions: Assumption[],
    ctx: ActorContext,
  ): Promise<ReviewRecord> {
    await this.assertAuthorized(projectKey, ctx);
    if (assumptions.length === 0) {
      throw new StateTransitionError('Updated assumptions must not be empty');
    }
    const review = await this.loadReview(signalId);
    if (review.state !== 'awaiting-manager' && review.state !== 'open') {
      throw new StateTransitionError(`Review for signal ${signalId} is ${review.state}; cannot resolve by assumption update`);
    }
    await this.assertNotSelfApproval(projectKey, review, ctx);
    const signal = await this.loadSignal(decisionId, signalId);
    const decision = await this.loadDecision(projectKey, decisionId);

    await this.appendAudit(decisionId, ctx, 'assumption-updated', 'assumptions',
      `Assumptions updated to resolve signal ${signalId} (${decision.assumptions.length} -> ${assumptions.length})`);
    const updatedDecision: DecisionRecord = { ...decision, assumptions };
    assertNoEmptyStrings(updatedDecision, 'decision');
    await this.store.set(ENTITY.decision, decisionKey(projectKey, decisionId), updatedDecision);

    const updated: ReviewRecord = {
      ...review,
      state: 'closed',
      closedAt: ctx.now,
      verdict: { action: 'assumptions-updated', assumptionCount: assumptions.length },
    };
    await this.appendAudit(decisionId, ctx, 'verdict-recorded', 'driftState',
      `Signal ${signalId} resolved by assumption update`);
    await this.store.set(ENTITY.review, reviewKey(signalId), updated);
    await this.saveSignal(decisionId, signalId, { ...signal, state: 'resolved' });
    await new SignalWriter(this.store).recompute(projectKey, decisionId, ctx.now);
    return updated;
  }

  /** Close a confirmed review once remediation is done. */
  async close(
    projectKey: string,
    decisionId: string,
    signalId: string,
    ctx: ActorContext,
  ): Promise<ReviewRecord> {
    await this.assertAuthorized(projectKey, ctx);
    await this.loadDecision(projectKey, decisionId);
    const review = await this.loadReview(signalId);
    if (review.state !== 'open') {
      throw new StateTransitionError(`Review for signal ${signalId} is ${review.state}; only an open review can be closed`);
    }
    const signal = await this.loadSignal(decisionId, signalId);
    const updated: ReviewRecord = { ...review, state: 'closed', closedAt: ctx.now, verdict: { action: 'closed' } };
    await this.appendAudit(decisionId, ctx, 'verdict-recorded', 'driftState',
      `Review for signal ${signalId} closed${review.jiraIssueKey ? ` (Jira issue ${review.jiraIssueKey})` : ''}`);
    await this.store.set(ENTITY.review, reviewKey(signalId), updated);
    await this.saveSignal(decisionId, signalId, { ...signal, state: 'resolved' });
    await new SignalWriter(this.store).recompute(projectKey, decisionId, ctx.now);
    return updated;
  }

  /**
   * Final human verdict on a confirmed (open) review: uphold, amend or
   * supersede. Needs an authorized reviewer and a written reason. Persists
   * verdict, reviewer and timestamp, writes a verdict-recorded audit entry,
   * closes the review exactly once and recomputes risk. Confirm alone is
   * NOT a final verdict.
   */
  async finalReview(
    projectKey: string,
    decisionId: string,
    signalId: string,
    verdict: 'uphold' | 'amend' | 'supersede',
    reason: string,
    ctx: ActorContext,
  ): Promise<ReviewRecord> {
    await this.assertAuthorized(projectKey, ctx);
    if (verdict !== 'uphold' && verdict !== 'amend' && verdict !== 'supersede') {
      throw new StateTransitionError('Verdict must be uphold, amend or supersede');
    }
    if (!reason || reason.trim().length === 0) {
      throw new StateTransitionError('A reason is required for a final verdict');
    }
    const review = await this.loadReview(signalId);
    if (review.state === 'closed' || review.state === 'dismissed') {
      throw new StateTransitionError(`Review for signal ${signalId} is already ${review.state}; a final verdict cannot be recorded twice`);
    }
    if (review.state !== 'open') {
      throw new StateTransitionError(`Review for signal ${signalId} is ${review.state}; it must be confirmed (open) before a final verdict`);
    }
    const soleSelf = await this.assertNotSelfApproval(projectKey, review, ctx);
    const signal = await this.loadSignal(decisionId, signalId);
    const decision = await this.loadDecision(projectKey, decisionId);
    if (verdict === 'supersede' && decision.status !== 'approved' && decision.status !== 'proposed') {
      throw new StateTransitionError(`Decision ${decisionId} is ${decision.status}; only proposed or approved decisions can be superseded`);
    }
    const cleanReason = reason.trim();
    const updated: ReviewRecord = {
      ...review,
      state: 'closed',
      closedAt: ctx.now,
      verdict: { action: verdict, reason: cleanReason, reviewer: ctx.actorId, at: ctx.now },
    };
    assertNoEmptyStrings(updated, 'review');
    await this.appendAudit(decisionId, ctx, 'verdict-recorded', 'driftState',
      `Final verdict ${verdict.toUpperCase()} on signal ${signalId} by ${ctx.actorId}${soleSelf ? ' (requester is the sole authorized reviewer)' : ''}: ${cleanReason}`);
    await this.store.set(ENTITY.review, reviewKey(signalId), updated);
    await this.saveSignal(decisionId, signalId, { ...signal, state: 'resolved' });
    if (verdict === 'supersede') {
      await this.appendAudit(decisionId, ctx, 'superseded', 'status',
        `Decision marked superseded by final review of signal ${signalId}`, { snapshot: decision });
      await this.store.set(ENTITY.decision, decisionKey(projectKey, decisionId), { ...decision, status: 'superseded' });
    }
    await new SignalWriter(this.store).recompute(projectKey, decisionId, ctx.now);
    return updated;
  }

  async getReview(signalId: string): Promise<ReviewRecord | null> {
    return this.store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
  }

  /**
   * Separation of duties: the person who requested a review cannot also
   * confirm, dismiss, resolve or finalize it while any OTHER authorized
   * reviewer exists. If the requester is the only authorized reviewer on the
   * site (a single-admin site), the action is allowed and the audit entry
   * says so explicitly ("sole authorized reviewer").
   */
  private async assertNotSelfApproval(projectKey: string, review: ReviewRecord, ctx: ActorContext): Promise<boolean> {
    if (!review.requestedBy || review.requestedBy !== ctx.actorId) return false;
    const others = routeForProject(await this.getConfig(), projectKey).recipientIds.filter((id) => id !== ctx.actorId);
    if (others.length > 0) {
      throw new AuthorizationError('The requester of a review cannot approve their own review; another authorized reviewer must act');
    }
    return true;
  }

  private async assertAuthorized(projectKey: string, ctx: ActorContext): Promise<void> {
    const config = await this.getConfig();
    if (!isAuthorizedReviewer(config, projectKey, ctx.actorId)) {
      throw new AuthorizationError(
        `Account ${ctx.actorId} is not an authorized reviewer for project ${projectKey}`,
      );
    }
  }

  private async loadDecision(projectKey: string, decisionId: string): Promise<DecisionRecord> {
    const d = await this.store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
    if (!d) throw new StateTransitionError(`Decision ${decisionId} not found in ${projectKey}`);
    return d;
  }

  private async loadSignal(decisionId: string, signalId: string): Promise<DriftSignalRecord> {
    const s = await this.store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, signalId));
    if (!s) throw new StateTransitionError(`Signal ${signalId} not found for decision ${decisionId}`);
    return s;
  }

  private async loadReview(signalId: string): Promise<ReviewRecord> {
    const r = await this.store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
    if (!r) throw new StateTransitionError(`No review exists for signal ${signalId}; request approval first`);
    return r;
  }

  private async saveSignal(decisionId: string, signalId: string, signal: DriftSignalRecord): Promise<void> {
    await this.store.set(ENTITY.driftSignal, signalKey(decisionId, signalId), signal);
  }

  private async appendAudit(
    decisionId: string,
    ctx: ActorContext,
    action: AuditAction,
    field: string,
    summary: string,
    payload?: Record<string, unknown>,
  ): Promise<void> {
    await appendDecisionAudit(this.store, {
      ...(payload ? { payload } : {}),
      decisionId,
      at: ctx.now,
      actorId: ctx.actorId,
      action,
      field,
      summary,
    });
  }
}

/** Locks older than this without an issueKey are treated as abandoned. */
export const CONFIRM_LOCK_STALE_MS = 10 * 60 * 1000;
