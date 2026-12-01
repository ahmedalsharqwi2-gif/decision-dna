import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { RegistryService } from '../src/registry/service';
import { baseDecision, NOW, PROJECT } from './helpers';

const NOW2 = '2026-12-10T12:01:00.000Z';

describe('registry service', () => {
  it('creates a decision and writes the first audit entry', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-1', NOW);
    const decision = await registry.getDecision(PROJECT, decisionId);
    assert.ok(decision);
    assert.equal(decision.driftState, 'clear');
    const verification = await registry.verifyAuditChain(decisionId);
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });

  it('audits evidence links and assumption updates in a verifiable chain', async () => {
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
    await registry.updateAssumptions(PROJECT, decisionId, [{ id: 'a-1', statement: 'Capacity stays at 2', status: 'valid' }], 'acct-2', NOW2);
    const chain = await registry.getAuditChain(decisionId);
    assert.equal(chain.length, 3);
    assert.deepEqual(
      chain.map((e) => e.action),
      ['created', 'updated', 'assumption-updated'],
    );
    const verification = await registry.verifyAuditChain(decisionId);
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });

  it('rejects empty-string attributes (platform storage constraint)', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    await assert.rejects(
      registry.createDecision(PROJECT, baseDecision({ title: '  ', createdAt: undefined as never }), 'acct-1', NOW),
      /Empty string/,
    );
  });

  it('rejects invalid storage keys', async () => {
    const store = new InMemoryEntityStore();
    await assert.rejects(store.get('decision', 'bad key with % symbols'), /Invalid storage key/);
  });
});
