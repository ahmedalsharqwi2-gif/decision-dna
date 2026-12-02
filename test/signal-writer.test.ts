import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluate } from '../src/drift/engine';
import { DEFAULT_CONFIG } from '../src/domain/config';
import { ENTITY, type DriftSignalRecord } from '../src/domain/types';
import { decisionKey, signalKey } from '../src/domain/keys';
import { RegistryService } from '../src/registry/service';
import { SignalWriter } from '../src/registry/signal-writer';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, ctx, issueUpdated, NOW, DECISION_ID, PROJECT } from './helpers';

const config = { ...DEFAULT_CONFIG, watchedProjects: [PROJECT] };

async function setup() {
  const store = new InMemoryEntityStore();
  const registry = new RegistryService(store);
  const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-1', NOW);
  await registry.linkEvidence(
    PROJECT,
    decisionId,
    { type: 'jira-issue', refId: 'SEC-42', relation: 'supports', criticality: 'critical', capturedAt: NOW, projectKey: PROJECT },
    'acct-1',
    NOW,
  );
  return { store, registry, decisionId };
}

describe('signal writer', () => {
  it('persists confirmed findings and moves the decision to violated', async () => {
    const { store, registry, decisionId } = await setup();
    const evidence = [ctx({}).evidence[0]!];
    const result = evaluate(decisionId, baseDecision(), evidence, issueUpdated('SEC-42', [{ field: 'status', from: 'Done', to: 'To Do' }]), config, NOW);
    const writer = new SignalWriter(store);
    const outcome = await writer.writeFindings(PROJECT, decisionId, result.confirmed, NOW);
    assert.equal(outcome.written.length, 1);

    const decision = await registry.getDecision(PROJECT, decisionId);
    assert.equal(decision!.driftState, 'violated');
    assert.ok(decision!.riskScore > 0, 'violated decision must carry a non-zero risk score');

    const signal = await store.get<DriftSignalRecord>(ENTITY.driftSignal, signalKey(decisionId, outcome.written[0]!.fingerprint));
    assert.ok(signal);
    assert.equal(signal.kind, 'confirmed');
    assert.equal(signal.state, 'open');
  });

  it('is idempotent: replaying the same event writes nothing new', async () => {
    const { store, decisionId } = await setup();
    const evidence = [ctx({}).evidence[0]!];
    const event = issueUpdated('SEC-42', [{ field: 'status', from: 'Done', to: 'To Do' }]);
    const result = evaluate(decisionId, baseDecision(), evidence, event, config, NOW);
    const writer = new SignalWriter(store);
    await writer.writeFindings(PROJECT, decisionId, result.confirmed, NOW);
    const second = await writer.writeFindings(PROJECT, decisionId, result.confirmed, NOW);
    assert.equal(second.written.length, 0);
    assert.equal(second.skippedDuplicates.length, 1);
  });

  it('flags (never violates) on potential findings only', async () => {
    const { store, registry, decisionId } = await setup();
    const decision = baseDecision({ sourcePageId: '123456' });
    const result = evaluate(decisionId, decision, [], { kind: 'page-updated', pageId: '123456', at: NOW }, config, NOW);
    assert.equal(result.potential.length, 1);
    const writer = new SignalWriter(store);
    await writer.writeFindings(PROJECT, decisionId, result.potential, NOW);
    const after = await registry.getDecision(PROJECT, decisionId);
    assert.equal(after!.driftState, 'flagged');
  });

  it('appends signal-raised entries to the audit chain', async () => {
    const { store, registry, decisionId } = await setup();
    const evidence = [ctx({}).evidence[0]!];
    const result = evaluate(decisionId, baseDecision(), evidence, issueUpdated('SEC-42', [{ field: 'status', from: 'Done', to: 'To Do' }]), config, NOW);
    await new SignalWriter(store).writeFindings(PROJECT, decisionId, result.confirmed, NOW);
    const chain = await registry.getAuditChain(decisionId);
    assert.ok(chain.some((e) => e.action === 'signal-raised'));
    const verification = await registry.verifyAuditChain(decisionId);
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });

  it('scores risk from open confirmed signals and self-heals a stale zero score on duplicates', async () => {
    const { store, registry, decisionId } = await setup();
    const evidence = [ctx({}).evidence[0]!];
    const result = evaluate(decisionId, baseDecision(), evidence, issueUpdated('SEC-42', [{ field: 'status', from: 'Done', to: 'To Do' }]), config, NOW);
    const writer = new SignalWriter(store);
    await writer.writeFindings(PROJECT, decisionId, result.confirmed, NOW);
    const scored = (await registry.getDecision(PROJECT, decisionId))!;
    assert.ok(scored.riskScore > 0 && scored.riskScore <= 100);
    scored.riskScore = 0;
    await store.set(ENTITY.decision, decisionKey(PROJECT, decisionId), scored);
    const again = await writer.writeFindings(PROJECT, decisionId, result.confirmed, NOW);
    assert.equal(again.skippedDuplicates.length, 1);
    assert.ok((await registry.getDecision(PROJECT, decisionId))!.riskScore > 0);
  });
});
