import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_CONFIG } from '../src/domain/config';
import { RegistryService } from '../src/registry/service';
import { RegistryAuthorizationError } from '../src/registry/authz';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, NOW, PROJECT } from './helpers';

const NOW2 = '2026-12-10T12:05:00.000Z';
const configWithManager = {
  ...DEFAULT_CONFIG,
  managersByProject: { [PROJECT]: ['acct-mgr'] },
};

function registryWithAuthz(store: InMemoryEntityStore) {
  return new RegistryService(store, async () => configWithManager);
}

describe('registry updateDecision', () => {
  it('applies a patch, audits each changed field, and preserves the prior version', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW);

    const updated = await registry.updateDecision(PROJECT, decisionId, {
      title: 'Approve v2.5 release',
      reviewDeadline: '2027-01-15T00:00:00.000Z',
    }, 'acct-owner', NOW2);

    assert.equal(updated.title, 'Approve v2.5 release');
    const chain = await registry.getAuditChain(decisionId);
    assert.deepEqual(chain.map((e) => e.action), ['created', 'updated', 'updated']);
    assert.deepEqual(chain.slice(1).map((e) => e.field).sort(), ['reviewDeadline', 'title']);
    // The first update entry carries the pre-mutation snapshot.
    const snapshot = chain[1]!.payload?.snapshot as { title?: string };
    assert.equal(snapshot.title, 'Approve v2.4 release');

    const versions = await registry.getVersionHistory(decisionId);
    assert.equal(versions.length, 1);
    assert.equal(versions[0]!.snapshot.title, 'Approve v2.4 release');
    assert.equal(versions[0]!.actorId, 'acct-owner');

    const verification = await registry.verifyAuditChain(decisionId);
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });

  it('is a no-op when the patch changes nothing', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW);
    await registry.updateDecision(PROJECT, decisionId, { title: 'Approve v2.4 release' }, 'acct-owner', NOW2);
    assert.equal((await registry.getAuditChain(decisionId)).length, 1);
  });

  it('validates status transitions', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId } = await registry.createDecision(
      PROJECT,
      baseDecision({ status: 'proposed', createdAt: undefined as never }),
      'acct-owner',
      NOW,
    );
    await registry.updateDecision(PROJECT, decisionId, { status: 'approved' }, 'acct-owner', NOW2);
    await assert.rejects(
      registry.updateDecision(PROJECT, decisionId, { status: 'proposed' }, 'acct-owner', NOW2),
      /Invalid status transition/,
    );
    await assert.rejects(
      registry.updateDecision(PROJECT, decisionId, { status: 'rejected' }, 'acct-owner', NOW2),
      /Invalid status transition/,
    );
  });

  it('rejects dependency updates that would create a cycle', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId: a } = await registry.createDecision(PROJECT, baseDecision({ title: 'A', createdAt: undefined as never }), 'acct-owner', NOW);
    const { decisionId: b } = await registry.createDecision(PROJECT, baseDecision({ title: 'B', createdAt: undefined as never }), 'acct-owner', NOW);
    await registry.updateDecision(PROJECT, a, {
      dependencies: [{ type: 'decision', refId: b, importance: 'normal' }],
    }, 'acct-owner', NOW2);
    await assert.rejects(
      registry.updateDecision(PROJECT, b, {
        dependencies: [{ type: 'decision', refId: a, importance: 'normal' }],
      }, 'acct-owner', NOW2),
      /Cyclic decision dependency/,
    );
  });

  it('rejects empty-string attributes in a patch', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW);
    await assert.rejects(
      registry.updateDecision(PROJECT, decisionId, { title: '   ' }, 'acct-owner', NOW2),
      /Empty string/,
    );
  });
});

describe('registry authorization (server-side)', () => {
  it('lets the owner, an approver, or a project manager update; rejects strangers', async () => {
    const store = new InMemoryEntityStore();
    const registry = registryWithAuthz(store);
    const { decisionId } = await registry.createDecision(
      PROJECT,
      baseDecision({ approverIds: ['acct-approver'], createdAt: undefined as never }),
      'acct-owner',
      NOW,
    );

    await registry.updateDecision(PROJECT, decisionId, { description: 'owner edit' }, 'acct-owner', NOW2);
    await registry.updateDecision(PROJECT, decisionId, { description: 'approver edit' }, 'acct-approver', NOW2);
    await registry.updateDecision(PROJECT, decisionId, { description: 'manager edit' }, 'acct-mgr', NOW2);
    await assert.rejects(
      registry.updateDecision(PROJECT, decisionId, { description: 'stranger edit' }, 'acct-stranger', NOW2),
      RegistryAuthorizationError,
    );
    const decision = await registry.getDecision(PROJECT, decisionId);
    assert.equal(decision!.description, 'manager edit');
  });
});

describe('supersedeDecision', () => {
  it('creates the successor and marks the old decision superseded, fully audited', async () => {
    const store = new InMemoryEntityStore();
    const registry = registryWithAuthz(store);
    const { decisionId: oldId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW);

    const { newDecisionId } = await registry.supersedeDecision(
      PROJECT,
      oldId,
      baseDecision({ title: 'Approve v3.0 release', status: 'proposed', createdAt: undefined as never }),
      'acct-owner',
      NOW2,
    );

    const oldDecision = await registry.getDecision(PROJECT, oldId);
    assert.equal(oldDecision!.status, 'superseded');
    const oldChain = await registry.getAuditChain(oldId);
    assert.deepEqual(oldChain.map((e) => e.action), ['created', 'superseded']);
    assert.match(oldChain[1]!.summary, new RegExp(newDecisionId));
    assert.ok(oldChain[1]!.payload?.snapshot);

    const newChain = await registry.getAuditChain(newDecisionId);
    assert.deepEqual(newChain.map((e) => e.action), ['created', 'updated']);
    assert.match(newChain[1]!.summary, new RegExp(oldId));

    assert.equal((await registry.verifyAuditChain(oldId)).ok, true);
    assert.equal((await registry.verifyAuditChain(newDecisionId)).ok, true);
  });

  it('refuses to supersede a terminal decision', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId } = await registry.createDecision(
      PROJECT,
      baseDecision({ status: 'rejected', createdAt: undefined as never }),
      'acct-owner',
      NOW,
    );
    await assert.rejects(
      registry.supersedeDecision(PROJECT, decisionId, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW2),
      /only proposed or approved/,
    );
  });
});
