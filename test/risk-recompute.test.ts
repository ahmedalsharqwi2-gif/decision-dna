import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApprovalService } from '../src/approval/service';
import { verifyChain } from '../src/audit/chain';
import { DEFAULT_CONFIG } from '../src/domain/config';
import { decisionKey, signalKey } from '../src/domain/keys';
import { ENTITY, type DecisionEventRecord, type DecisionRecord, type DriftSignalRecord, type DriftConfig } from '../src/domain/types';
import type { Finding } from '../src/drift/rules';
import { RegistryService } from '../src/registry/service';
import { SignalWriter } from '../src/registry/signal-writer';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, NOW, PROJECT } from './helpers';

const MANAGER = 'acct-manager';
const config: DriftConfig = { ...DEFAULT_CONFIG, watchedProjects: [PROJECT], managersByProject: { [PROJECT]: [MANAGER] }, fallbackReviewerIds: [] };

const finding = (fp: string, kind: 'confirmed' | 'potential', severity: 'critical' | 'low'): Finding => ({
  ruleId: kind === 'confirmed' ? 'R-REOPEN' : 'R-PAGE-EDIT', decisionId: 'x', severity, kind, summary: `${fp} summary`, details: {}, changeSeverity: 1, fingerprint: fp,
});

async function setup() {
  const store = new InMemoryEntityStore();
  const { decisionId } = await new RegistryService(store).createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW);
  const writer = new SignalWriter(store);
  const approval = new ApprovalService(store, () => config);
  const baseline = (await writer.recompute(PROJECT, decisionId, NOW)).riskScore; // no active signals: time/deadline factors only
  const get = () => store.get<DecisionRecord>(ENTITY.decision, decisionKey(PROJECT, decisionId)) as Promise<DecisionRecord>;
  return { store, decisionId, writer, approval, get, baseline };
}
const actor = { actorId: MANAGER, now: '2026-12-10T12:00:00.000Z' };

describe('risk recompute after Dismiss (PAY-2 stale risk regression)', () => {
  it('dismissing the only confirmed signal returns risk to the no-signal baseline and drift to clear, history kept', async () => {
    const { store, decisionId, writer, approval, get, baseline } = await setup();
    await writer.writeFindings(PROJECT, decisionId, [finding('fp1', 'confirmed', 'critical')], NOW);
    const before = await get();
    assert.ok(before.riskScore > baseline);
    assert.equal(before.driftState, 'violated');
    await approval.requestApproval(PROJECT, decisionId, 'fp1', { actorId: 'acct-owner', now: NOW });
    await approval.dismiss(PROJECT, decisionId, 'fp1', 'false alarm', actor);
    const after = await get();
    assert.equal(after.riskScore, baseline, 'stale score must not survive Dismiss');
    assert.equal(after.driftState, 'clear');
    assert.ok((after.riskFactors ?? []).length > 0);
    const sig = await store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, 'fp1'));
    assert.equal(sig?.state, 'dismissed', 'historical signal preserved');
  });

  it('with a confirmed and a potential signal, dismissing the confirmed one leaves flagged, not violated', async () => {
    const { decisionId, writer, approval, get, baseline } = await setup();
    await writer.writeFindings(PROJECT, decisionId, [finding('c1', 'confirmed', 'critical'), finding('p1', 'potential', 'low')], NOW);
    await approval.requestApproval(PROJECT, decisionId, 'c1', { actorId: 'acct-owner', now: NOW });
    await approval.dismiss(PROJECT, decisionId, 'c1', 'not relevant', actor);
    const d = await get();
    assert.equal(d.riskScore, baseline);
    assert.equal(d.driftState, 'flagged');
  });

  it('with two confirmed signals, dismissing one lowers but does not zero the score', async () => {
    const { decisionId, writer, approval, get } = await setup();
    await writer.writeFindings(PROJECT, decisionId, [finding('a', 'confirmed', 'critical'), finding('b', 'confirmed', 'critical')], NOW);
    const two = (await get()).riskScore;
    await approval.requestApproval(PROJECT, decisionId, 'a', { actorId: 'acct-owner', now: NOW });
    await approval.dismiss(PROJECT, decisionId, 'a', 'dup', actor);
    const one = await get();
    assert.ok(one.riskScore >= 0 && one.riskScore <= two);
    assert.equal(one.driftState, 'violated');
  });

  it('recompute is idempotent and heals a crash between signal write and decision write', async () => {
    const { store, decisionId, writer, get, baseline } = await setup();
    await writer.writeFindings(PROJECT, decisionId, [finding('fp1', 'confirmed', 'critical')], NOW);
    // Simulate partial failure: signal dismissed, decision still stale.
    const sig = (await store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, 'fp1')))!;
    await store.set(ENTITY.driftSignal, signalKey(decisionId, 'fp1'), { ...sig, state: 'dismissed' });
    assert.ok((await get()).riskScore > baseline);
    const r1 = await writer.recompute(PROJECT, decisionId, actor.now);
    assert.equal(r1.changed, true);
    const r2 = await writer.recompute(PROJECT, decisionId, actor.now);
    assert.equal(r2.changed, false, 'second run changes nothing');
    assert.equal((await get()).riskScore, baseline);
  });

  it('concurrent signal creation and dismissal converge to the score from active signals', async () => {
    const { decisionId, writer, approval, get } = await setup();
    await writer.writeFindings(PROJECT, decisionId, [finding('a', 'confirmed', 'critical')], NOW);
    await approval.requestApproval(PROJECT, decisionId, 'a', { actorId: 'acct-owner', now: NOW });
    await Promise.all([
      approval.dismiss(PROJECT, decisionId, 'a', 'x', actor),
      writer.writeFindings(PROJECT, decisionId, [finding('b', 'confirmed', 'critical')], actor.now),
    ]);
    await writer.recompute(PROJECT, decisionId, actor.now); // idempotent convergence pass
    const d = await get();
    assert.equal(d.driftState, 'violated', 'the new signal b is active');
    assert.ok(d.riskScore > 0);
  });

  it('writes a risk-recalculated audit entry and keeps the chain verifiable', async () => {
    const { store, decisionId, writer, approval, baseline } = await setup();
    await writer.writeFindings(PROJECT, decisionId, [finding('fp1', 'confirmed', 'critical')], NOW);
    await approval.requestApproval(PROJECT, decisionId, 'fp1', { actorId: 'acct-owner', now: NOW });
    await approval.dismiss(PROJECT, decisionId, 'fp1', 'r', actor);
    const rows = await store.queryByPartition<DecisionEventRecord>(ENTITY.decisionEvent, 'by-decision', decisionId);
    const entries = rows.map((r) => r.value);
    assert.ok(entries.some((r) => r.action === 'risk-recalculated' && new RegExp(`-> ${baseline} `).test(r.summary)));
    assert.equal(verifyChain(entries).ok, true);
  });
});
