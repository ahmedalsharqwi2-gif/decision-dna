import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEMO, buildDemoSeed, seedDemo } from '../src/demo/seed';
import { ENTITY, type DecisionRecord, type EvidenceRecord } from '../src/domain/types';
import { RegistryService } from '../src/registry/service';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { NOW } from './helpers';

describe('demo seed', () => {
  it('targets PAY / DEC page 65686 / PAY-1..3 and is labelled synthetic', () => {
    const seed = buildDemoSeed(NOW);
    assert.equal(seed.decision.projectKey, 'PAY');
    assert.equal(seed.decision.sourcePageId, '65686');
    assert.deepEqual(seed.evidence.map((e) => e.refId), ['PAY-1', 'PAY-2', 'PAY-3']);
    assert.ok(seed.decision.title.includes('SYNTHETIC'));
    assert.ok(seed.decision.description.includes('SYNTHETIC'));
    assert.ok(seed.decision.assumptions.every((a) => a.statement.startsWith('SYNTHETIC')));
  });

  it('creates the decision with three evidence links and a verifiable audit chain', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId, created } = await seedDemo(store, 'acct-tester', NOW);
    assert.equal(created, true);
    const decision = await registry.getDecision(DEMO.projectKey, decisionId);
    assert.ok(decision);
    assert.equal(decision!.status, 'approved');
    const evidence = await store.queryByPartition<EvidenceRecord>(ENTITY.evidence, 'by-decision', decisionId);
    assert.equal(evidence.length, 3);
    const verification = await registry.verifyAuditChain(decisionId);
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });

  it('creates a downstream decision depending on the first (impact path exists)', async () => {
    const store = new InMemoryEntityStore();
    const { decisionId } = await seedDemo(store, 'acct-tester', NOW);
    const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', DEMO.projectKey);
    const downstream = rows.find((r) => r.value.title === DEMO.downstreamTitle);
    assert.ok(downstream, 'downstream decision seeded');
    assert.ok(downstream!.value.title.includes('SYNTHETIC'));
    assert.deepEqual(downstream!.value.dependencies, [
      { type: 'decision', refId: decisionId, importance: 'critical', note: 'SYNTHETIC: phase 2 builds on the approved PAY rollout' },
    ]);
    const { analyzeImpact } = await import('../src/registry/impact');
    const impact = await analyzeImpact(store, DEMO.projectKey, decisionId);
    assert.equal(impact.direct.length, 1);
    assert.equal(impact.direct[0]!.decisionId, downstream!.key.split('#')[2]!);
  });

  it('is idempotent: a second run returns the same decision and writes nothing new', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const first = await seedDemo(store, 'acct-tester', NOW);
    const second = await seedDemo(store, 'acct-tester', '2026-12-10T13:00:00.000Z');
    assert.equal(second.created, false);
    assert.equal(second.decisionId, first.decisionId);
    const chain = await registry.getAuditChain(first.decisionId);
    assert.equal(chain.length, 4, 'created + 3 evidence links on the first decision, nothing more');
  });
});

describe('demo seed repair (older installs)', () => {
  it('backfills risk factors and creates the missing downstream decision, idempotently', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    // Simulate an old-build seed: main decision with NO riskFactors, no downstream.
    const seed = buildDemoSeed(NOW);
    const { decisionId } = await registry.createDecision(DEMO.projectKey, seed.decision, 'acct-tester', NOW);

    const first = await seedDemo(store, 'acct-tester', NOW);
    assert.equal(first.created, false);
    assert.equal(first.decisionId, decisionId);
    assert.equal(first.repaired, true);

    const repaired = await registry.getDecision(DEMO.projectKey, decisionId);
    assert.ok(repaired!.riskFactors && repaired!.riskFactors.length === 6, 'risk breakdown backfilled');

    const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', DEMO.projectKey);
    assert.ok(rows.some((r) => r.value.title === DEMO.downstreamTitle), 'downstream decision created');

    // Second run repairs nothing and appends no further audit entries.
    const chainLength = (await registry.getAuditChain(decisionId)).length;
    const second = await seedDemo(store, 'acct-tester', NOW);
    assert.equal(second.repaired, false);
    assert.equal((await registry.getAuditChain(decisionId)).length, chainLength, 'no repeat backfill');
  });
});
