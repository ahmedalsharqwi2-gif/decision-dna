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
const ADMIN = 'acct-site-admin';
const STRANGER = 'acct-stranger';
const SIGNAL_ID = 'fp-test-signal-1';
const LATER = '2026-12-10T12:30:00.000Z';

const config: DriftConfig = {
  ...DEFAULT_CONFIG,
  watchedProjects: [PROJECT],
  managersByProject: { [PROJECT]: [MANAGER] },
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

    const req = await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [ADMIN], now: NOW });
    assert.equal(req.created, true);
    assert.equal(req.routing.route, 'manager');
    assert.deepEqual(req.routing.recipientIds, [MANAGER]);
    assert.equal(calls.length, 0, 'no issue before manager confirm');

    const confirmed = await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, siteAdminIds: [ADMIN], now: LATER }, fakeCreator(calls));
    assert.equal(calls.length, 1, 'issue created once, after confirm');
    assert.equal(confirmed.issueKey, `${PROJECT}-999`);
    assert.equal(confirmed.review.state, 'open');
    assert.equal(confirmed.review.approvedBy, MANAGER);
    assert.equal(confirmed.review.jiraIssueKey, `${PROJECT}-999`);
  });

  it('requestApproval is idempotent while awaiting a manager', async () => {
    const { approval, decisionId } = await seeded();
    const first = await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [], now: NOW });
    const second = await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [], now: LATER });
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(second.review.state, 'awaiting-manager');
  });

  it('blocks a non-manager from confirming, and creates NO issue', async () => {
    const { approval, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [ADMIN], now: NOW });
    const calls: CreateIssuePayload[] = [];
    await assert.rejects(
      approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: STRANGER, siteAdminIds: [ADMIN], now: LATER }, fakeCreator(calls)),
      AuthorizationError,
    );
    assert.equal(calls.length, 0, 'unauthorized confirm must not create an issue');
  });

  it('blocks a site admin from acting when the project HAS managers', async () => {
    const { approval, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [ADMIN], now: NOW });
    await assert.rejects(
      approval.dismiss(PROJECT, decisionId, SIGNAL_ID, 'not real drift', { actorId: ADMIN, siteAdminIds: [ADMIN], now: LATER }),
      AuthorizationError,
    );
  });

  it('site-admin fallback works when no managers are configured', async () => {
    const fallbackCfg: DriftConfig = { ...config, managersByProject: {} };
    const { approval, decisionId } = await seeded(fallbackCfg);
    const req = await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [ADMIN], now: NOW });
    assert.equal(req.routing.route, 'site-admin');
    const calls: CreateIssuePayload[] = [];
    const confirmed = await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: ADMIN, siteAdminIds: [ADMIN], now: LATER }, fakeCreator(calls));
    assert.equal(confirmed.review.state, 'open');
    assert.equal(calls.length, 1);
  });

  it('refuses to route when neither managers nor site admins exist', async () => {
    const fallbackCfg: DriftConfig = { ...config, managersByProject: {} };
    const { approval, decisionId } = await seeded(fallbackCfg);
    await assert.rejects(
      approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [], now: NOW }),
      StateTransitionError,
    );
  });

  it('dismiss requires a reason and moves signal to dismissed', async () => {
    const { approval, store, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [], now: NOW });
    await assert.rejects(
      approval.dismiss(PROJECT, decisionId, SIGNAL_ID, '   ', { actorId: MANAGER, siteAdminIds: [], now: LATER }),
      /reason is required/,
    );
    const review = await approval.dismiss(PROJECT, decisionId, SIGNAL_ID, 'Duplicate of SEC-7', { actorId: MANAGER, siteAdminIds: [], now: LATER });
    assert.equal(review.state, 'dismissed');
    assert.equal(review.dismissReason, 'Duplicate of SEC-7');
    const signal = await store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, SIGNAL_ID));
    assert.equal(signal!.state, 'dismissed');
  });

  it('update-assumptions resolves the signal and closes the review', async () => {
    const { approval, store, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [], now: NOW });
    const review = await approval.resolveByAssumptionUpdate(
      PROJECT,
      decisionId,
      SIGNAL_ID,
      [{ id: 'a-1', statement: 'Capacity reduced to 1 dev', status: 'valid' }],
      { actorId: MANAGER, siteAdminIds: [], now: LATER },
    );
    assert.equal(review.state, 'closed');
    assert.deepEqual(review.verdict, { action: 'assumptions-updated', assumptionCount: 1 });
    const signal = await store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, SIGNAL_ID));
    assert.equal(signal!.state, 'resolved');
  });

  it('confirm on a non-awaiting review throws (no double issue creation)', async () => {
    const { approval, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [], now: NOW });
    const calls: CreateIssuePayload[] = [];
    await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, siteAdminIds: [], now: LATER }, fakeCreator(calls));
    await assert.rejects(
      approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, siteAdminIds: [], now: '2026-12-10T12:45:00.000Z' }, fakeCreator(calls)),
      StateTransitionError,
    );
    assert.equal(calls.length, 1);
  });

  it('every workflow step lands in a still-verifiable audit chain', async () => {
    const { approval, registry, decisionId } = await seeded();
    await approval.requestApproval(PROJECT, decisionId, SIGNAL_ID, { actorId: 'acct-owner', siteAdminIds: [], now: NOW });
    const calls: CreateIssuePayload[] = [];
    await approval.confirm(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, siteAdminIds: [], now: LATER }, fakeCreator(calls));
    await approval.close(PROJECT, decisionId, SIGNAL_ID, { actorId: MANAGER, siteAdminIds: [], now: '2026-12-10T13:00:00.000Z' });
    const chain = await registry.getAuditChain(decisionId);
    const actions = chain.map((e) => e.action);
    assert.ok(actions.includes('review-requested'));
    assert.ok(actions.includes('review-approved'));
    assert.ok(actions.includes('verdict-recorded'));
    const verification = await registry.verifyAuditChain(decisionId);
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });
});
