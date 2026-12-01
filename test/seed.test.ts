import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEMO, buildDemoSeed, seedDemo } from '../src/demo/seed';
import { ENTITY, type EvidenceRecord } from '../src/domain/types';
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

  it('is idempotent: a second run returns the same decision and writes nothing new', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const first = await seedDemo(store, 'acct-tester', NOW);
    const second = await seedDemo(store, 'acct-tester', '2026-12-10T13:00:00.000Z');
    assert.equal(second.created, false);
    assert.equal(second.decisionId, first.decisionId);
    const chain = await registry.getAuditChain(first.decisionId);
    assert.equal(chain.length, 4, 'created + 3 evidence links, nothing more');
  });
});
