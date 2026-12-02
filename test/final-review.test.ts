import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApprovalService, AuthorizationError, StateTransitionError } from '../src/approval/service';
import { verifyChain } from '../src/audit/chain';
import { DEFAULT_CONFIG } from '../src/domain/config';
import { decisionKey, reviewKey } from '../src/domain/keys';
import { ENTITY, type DecisionRecord, type DriftConfig, type ReviewRecord } from '../src/domain/types';
import type { Finding } from '../src/drift/rules';
import { RegistryService } from '../src/registry/service';
import { SignalWriter } from '../src/registry/signal-writer';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, NOW, PROJECT } from './helpers';

const REQ = 'acct-requester';
const MGR2 = 'acct-manager-2';
const finding = (fp: string): Finding => ({
  ruleId: 'R-REOPEN', decisionId: 'x', severity: 'critical', kind: 'confirmed', summary: `${fp} s`, details: {}, changeSeverity: 1, fingerprint: fp,
});
const create = async (managers: string[]) => {
  const config: DriftConfig = { ...DEFAULT_CONFIG, watchedProjects: [PROJECT], managersByProject: { [PROJECT]: managers }, fallbackReviewerIds: [] };
  const store = new InMemoryEntityStore();
  const { decisionId } = await new RegistryService(store).createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW);
  await new SignalWriter(store).writeFindings(PROJECT, decisionId, [finding('fp1')], NOW);
  const approval = new ApprovalService(store, () => config);
  await approval.requestApproval(PROJECT, decisionId, 'fp1', { actorId: REQ, now: NOW });
  const issue = async () => ({ issueKey: 'KAN-9' });
  return { store, decisionId, approval, issue };
};
const at = (actorId: string) => ({ actorId, now: '2026-12-10T12:00:00.000Z' });

describe('separation of duties', () => {
  it('requester cannot confirm, dismiss or finalize their own review when another reviewer exists', async () => {
    const { decisionId, approval, issue } = await create([REQ, MGR2]);
    await assert.rejects(approval.confirm(PROJECT, decisionId, 'fp1', at(REQ), issue), AuthorizationError);
    await assert.rejects(approval.dismiss(PROJECT, decisionId, 'fp1', 'r', at(REQ)), AuthorizationError);
    await approval.confirm(PROJECT, decisionId, 'fp1', at(MGR2), issue);
    await assert.rejects(approval.finalReview(PROJECT, decisionId, 'fp1', 'uphold', 'ok', at(REQ)), AuthorizationError);
  });
  it('sole authorized reviewer may act and the audit entry says so', async () => {
    const { store, decisionId, approval, issue } = await create([REQ]);
    await approval.confirm(PROJECT, decisionId, 'fp1', at(REQ), issue);
    const chain = await new RegistryService(store).getAuditChain(decisionId);
    assert.ok(chain.some((e) => /sole authorized reviewer/.test(e.summary)));
  });
  it('unauthorized user cannot finalize', async () => {
    const { decisionId, approval, issue } = await create([MGR2]);
    await approval.confirm(PROJECT, decisionId, 'fp1', at(MGR2), issue);
    await assert.rejects(approval.finalReview(PROJECT, decisionId, 'fp1', 'uphold', 'ok', at('acct-rando')), AuthorizationError);
  });
});

describe('final review verdict', () => {
  it('confirm is not final; verdict needs open review and reason; persists reviewer and time; no duplicate closure', async () => {
    const { store, decisionId, approval, issue } = await create([MGR2]);
    await assert.rejects(approval.finalReview(PROJECT, decisionId, 'fp1', 'uphold', 'x', at(MGR2)), StateTransitionError);
    await approval.confirm(PROJECT, decisionId, 'fp1', at(MGR2), issue);
    const r = await store.get<ReviewRecord>(ENTITY.review, reviewKey('fp1'));
    assert.equal(r?.state, 'open');
    await assert.rejects(approval.finalReview(PROJECT, decisionId, 'fp1', 'uphold', '  ', at(MGR2)), StateTransitionError);
    const done = await approval.finalReview(PROJECT, decisionId, 'fp1', 'uphold', 'evidence re-checked', at(MGR2));
    assert.equal(done.state, 'closed');
    assert.deepEqual(done.verdict, { action: 'uphold', reason: 'evidence re-checked', reviewer: MGR2, at: at(MGR2).now });
    await assert.rejects(approval.finalReview(PROJECT, decisionId, 'fp1', 'amend', 'again', at(MGR2)), StateTransitionError);
    const d = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(PROJECT, decisionId));
    assert.equal(d?.driftState, 'clear');
    assert.equal(d?.status, 'approved');
    const chain = await new RegistryService(store).getAuditChain(decisionId);
    assert.equal(chain.filter((e) => /Final verdict UPHOLD/.test(e.summary)).length, 1);
    assert.ok(verifyChain(chain).ok);
  });
  it('supersede marks the decision superseded with an audit entry; invalid verdict rejected', async () => {
    const { store, decisionId, approval, issue } = await create([MGR2]);
    await approval.confirm(PROJECT, decisionId, 'fp1', at(MGR2), issue);
    await assert.rejects(approval.finalReview(PROJECT, decisionId, 'fp1', 'nope' as never, 'r', at(MGR2)), StateTransitionError);
    await approval.finalReview(PROJECT, decisionId, 'fp1', 'supersede', 'replaced by new plan', at(MGR2));
    const d = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(PROJECT, decisionId));
    assert.equal(d?.status, 'superseded');
    assert.ok(verifyChain(await new RegistryService(store).getAuditChain(decisionId)).ok);
  });
});
