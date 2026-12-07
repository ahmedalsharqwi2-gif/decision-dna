import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApprovalService, AuthorizationError, StateTransitionError } from '../src/approval/service';
import type { CreateIssuePayload } from '../src/approval/issue-creator';
import { DEFAULT_CONFIG } from '../src/domain/config';
import { signalKey } from '../src/domain/keys';
import type { DriftConfig, DriftSignalRecord } from '../src/domain/types';
import { ENTITY } from '../src/domain/types';
import { RegistryService } from '../src/registry/service';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, NOW, PROJECT } from './helpers';

const MANAGER = 'acct-manager';
const FALLBACK = 'acct-fallback';
const STRANGER = 'acct-stranger';
const SIGNAL_ID = 'fp-test-signal-1';
const LATER = '2026-12-10T12:30:00.000Z';

const config: DriftConfig = {
  ...DEFAULT_CONFIG,
  watchedProjects: [PROJECT],
  managersByProject: { [PROJECT]: [MANAGER] },
  fallbackReviewerIds: [FALLBACK],
};

async function seeded(cfg: DriftConfig = config) {
  const store = new InMemoryEntityStore();
  const registry = new RegistryService(store);
  const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW);
  const signal: DriftSignalRecord = {
    decisionId,
    ruleId: 'R-REOPEN',
    severity: 'high',
    kind: 'confirmed',
    state: 'open',
    detectedAt: NOW,
    summary: 'Evidence issue SEC-42 reopened',
    detailsRef: 'none',
  };
  await store.set(ENTITY.driftSignal, signalKey(decisionId, SIGNAL_ID), signal);
  const approval = new ApprovalService(store, () => cfg);
  return { store, registry, approval, decisionId };
}

function fakeCreator(calls: CreateIssuePayload[]) {
  return async (payload: CreateIssuePayload) => {
    calls.push(payload);
    return { issueKey: `${payload.fields.project.key}-999` };
  };
}

describe('approval workflow', () => {
  it('request -> confirm creates the Jira issue exactly once, and only after confirm', async () => {
    const { approval, decisionId } = await seeded();
    const calls: CreateIssuePayload[] = [];

    const req = await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    assert.equal(req.created, true);
    assert.equal(req.routing.route, 'manager');
    assert.deepEqual(req.routing.recipientIds, [MANAGER]);
    assert.equal(calls.length, 0, 'no issue before manager confirm');

    const confirmed = await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, now: LATER }, fakeCreator(calls));
    assert.equal(calls.length, 1, 'issue created once, after confirm');
    assert.equal(confirmed.issueKey, `${PROJECT}-999`);
    assert.equal(confirmed.review.state, 'open');
    assert.equal(confirmed.review.approvedBy, MANAGER);
    assert.equal(confirmed.review.jiraIssueKey, `${PROJECT}-999`);
  });

  it('requestApproval is idempotent while awaiting a manager', async () => {
    const { approval, decisionId } = await seeded();
    const first = await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    const second = await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: LATER });
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(second.review.state, 'awaiting-manager');
  });

  it('blocks a non-manager from confirming, and creates NO issue', async () => {
    const { approval, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    const calls: CreateIssuePayload[] = [];
    await assert.rejects(
      approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: STRANGER, now: LATER }, fakeCreator(calls)),
      AuthorizationError,
    );
    assert.equal(calls.length, 0, 'unauthorized confirm must not create an issue');
  });

  it('blocks a fallback reviewer from acting when the project HAS managers', async () => {
    const { approval, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    await assert.rejects(
      approval.dismiss(PROJECT, decisionId, SIGNAL_ID, 'not real drift', { actorId: FALLBACK, now: LATER }),
      AuthorizationError,
    );
  });

  it('configured fallback reviewers can act when no managers are configured', async () => {
    const fallbackCfg: DriftConfig = { ...config, managersByProject: {} };
    const { approval, decisionId } = await seeded(fallbackCfg);
    const req = await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    assert.equal(req.routing.route, 'fallback');
    assert.deepEqual(req.routing.recipientIds, [FALLBACK]);
    const calls: CreateIssuePayload[] = [];
    const confirmed = await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: FALLBACK, now: LATER }, fakeCreator(calls));
    assert.equal(confirmed.review.state, 'open');
    assert.equal(calls.length, 1);
  });

  it('refuses to route when neither managers nor fallback reviewers exist', async () => {
    const noRouteCfg: DriftConfig = { ...config, managersByProject: {}, fallbackReviewerIds: [] };
    const { approval, decisionId } = await seeded(noRouteCfg);
    await assert.rejects(
      approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW }),
      StateTransitionError,
    );
  });

  it('dismiss requires a reason and moves signal to dismissed', async () => {
    const { approval, store, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    await assert.rejects(
      approval.dismiss(PROJECT, decisionId, SIGNAL_ID, '   ', { actorId: MANAGER, now: LATER }),
      /reason is required/,
    );
    const review = await approval.dismiss(PROJECT, decisionId, SIGNAL_ID, 'Duplicate of SEC-7', { actorId: MANAGER, now: LATER });
    assert.equal(review.state, 'dismissed');
    assert.equal(review.dismissReason, 'Duplicate of SEC-7');
    const signal = await store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, SIGNAL_ID));
    assert.equal(signal!.state, 'dismissed');
  });

  it('update-assumptions resolves the signal and closes the review', async () => {
    const { approval, store, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    const review = await approval.resolveByAssumptionUpdate(
      PROJECT,
      decisionId,
      SIGNAL_ID,
      [{ id: 'a-1', statement: 'Capacity reduced to 1 dev', status: 'valid' }],
      { actorId: MANAGER, now: LATER },
    );
    assert.equal(review.state, 'closed');
    assert.deepEqual(review.verdict, { action: 'assumptions-updated', assumptionCount: 1 });
    const signal = await store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, SIGNAL_ID));
    assert.equal(signal!.state, 'resolved');
  });

  it('confirm on a non-awaiting review throws (no double issue creation)', async () => {
    const { approval, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    const calls: CreateIssuePayload[] = [];
    await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, now: LATER }, fakeCreator(calls));
    await assert.rejects(
      approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, now: '2026-12-10T12:45:00.000Z' }, fakeCreator(calls)),
      StateTransitionError,
    );
    assert.equal(calls.length, 1);
  });

  it('every workflow step lands in a still-verifiable audit chain', async () => {
    const { approval, registry, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    const calls: CreateIssuePayload[] = [];
    await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, now: LATER }, fakeCreator(calls));
    await approval.close(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, now: '2026-12-10T13:00:00.000Z' });
    const chain = await registry.getAuditChain(decisionId);
    const actions = chain.map((e) => e.action);
    assert.ok(actions.includes('review-requested'));
    assert.ok(actions.includes('review-approved'));
    assert.ok(actions.includes('verdict-recorded'));
    const verification = await registry.verifyAuditChain(decisionId);
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });
});

describe('permission hardening (server-side)', () => {
  it('a stranger and a non-listed fallback reviewer cannot confirm, dismiss or update, and no Jira issue is created', async () => {
    const { approval, decisionId } = await seeded();
    const calls: CreateIssuePayload[] = [];
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    for (const who of [STRANGER, FALLBACK, 'acct-owner']) {
      await assert.rejects(() => approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: who, now: LATER }, fakeCreator(calls)), AuthorizationError);
      await assert.rejects(() => approval.dismiss(PROJECT, decisionId, SIGNAL_ID, 'no', { actorId: who, now: LATER }), AuthorizationError);
    }
    assert.equal(calls.length, 0);
  });
});

describe('project binding of the decision (cross-project hardening)', () => {
  const OTHER = 'OTHR';
  const OTHER_MANAGER = 'acct-other-manager';
  const cfg: DriftConfig = {
    ...config,
    watchedProjects: [PROJECT, OTHER],
    managersByProject: { [PROJECT]: [MANAGER], [OTHER]: [OTHER_MANAGER] },
  };

  it('a manager of another project cannot request, dismiss or close a decision from this project', async () => {
    const { store, approval, decisionId } = await seeded(cfg);
    const foreign = { actorId: OTHER_MANAGER, now: LATER };
    await assert.rejects(() => approval.requestApproval(OTHER, decisionId, SIGNAL_ID, foreign), StateTransitionError);
    assert.equal(await approval.getReview(SIGNAL_ID), null);

    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    await assert.rejects(() => approval.dismiss(OTHER, decisionId, SIGNAL_ID, 'not mine', foreign), /not found in OTHR/);
    await assert.rejects(() => approval.close(OTHER, decisionId, SIGNAL_ID, foreign), /not found in OTHR/);
    const review = await approval.getReview(SIGNAL_ID);
    assert.equal(review?.state, 'awaiting-manager');
    const sig = await store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, SIGNAL_ID));
    assert.equal(sig?.state, 'under-review');
  });
});

describe('interrupted confirm recovery (orphan review issue)', () => {
  it('adopts an existing labelled issue instead of creating a second one', async () => {
    const { approval, decisionId } = await seeded();
    const calls: CreateIssuePayload[] = [];
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    const confirmed = await approval.confirm(
      PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, now: LATER }, fakeCreator(calls),
      async () => 'PROJ-123',
    );
    assert.equal(calls.length, 0, 'no second issue when one already carries the signal label');
    assert.equal(confirmed.issueKey, 'PROJ-123');
    assert.equal(confirmed.review.jiraIssueKey, 'PROJ-123');
    assert.equal(confirmed.review.state, 'open');
  });

  it('creates the issue, labelled for the signal, when none exists', async () => {
    const { approval, decisionId } = await seeded();
    const calls: CreateIssuePayload[] = [];
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, now: LATER }, fakeCreator(calls), async () => undefined);
    assert.equal(calls.length, 1);
    assert.ok(calls[0]!.fields.labels.some((l) => l.startsWith('dd-sig-')));
  });

  it('a failing search does not block a normal confirm', async () => {
    const { approval, decisionId } = await seeded();
    const calls: CreateIssuePayload[] = [];
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', now: NOW });
    const confirmed = await approval.confirm(
      PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, now: LATER }, fakeCreator(calls),
      async () => { throw new Error('search down'); },
    );
    assert.equal(calls.length, 1);
    assert.equal(confirmed.review.state, 'open');
  });
});
