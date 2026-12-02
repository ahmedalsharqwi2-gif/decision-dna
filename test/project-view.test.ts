import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { signalKey } from '../src/domain/keys';
import { ENTITY, type DriftSignalRecord } from '../src/domain/types';
import { listProjectDecisions } from '../src/panels/project-view';
import { RegistryService } from '../src/registry/service';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, NOW, PROJECT } from './helpers';

async function seeded() {
  const store = new InMemoryEntityStore();
  const registry = new RegistryService(store);
  const a = await registry.createDecision(PROJECT, baseDecision({ title: 'A violated', driftState: undefined as never, riskScore: undefined as never, createdAt: undefined as never }), 'acct', NOW);
  const b = await registry.createDecision(PROJECT, baseDecision({ title: 'B clear', createdAt: undefined as never }), 'acct', NOW);
  // Force drift/risk values post-creation (registry defaults to clear/0).
  const storeAny = store;
  const dA = (await registry.getDecision(PROJECT, a.decisionId))!;
  await storeAny.set(ENTITY.decision, a.key, { ...dA, driftState: 'violated', riskScore: 80 });
  const mkSignal = async (decisionId: string, fp: string, state: DriftSignalRecord['state']) => {
    const signal: DriftSignalRecord = {
      decisionId, ruleId: 'R-REOPEN', severity: 'high', kind: 'confirmed',
      state, detectedAt: NOW, summary: `s-${fp}`, detailsRef: 'none',
    };
    await store.set(ENTITY.driftSignal, signalKey(decisionId, fp), signal);
  };
  await mkSignal(a.decisionId, 'fp1', 'open');
  await mkSignal(a.decisionId, 'fp2', 'under-review');
  await mkSignal(a.decisionId, 'fp3', 'resolved');
  await mkSignal(b.decisionId, 'fp4', 'dismissed');
  return { store, a, b };
}

describe('project decisions read view', () => {
  it('lists every decision in the project with open/total signal counts, violated first', async () => {
    const { store } = await seeded();
    const rows = await listProjectDecisions(store, PROJECT);
    assert.equal(rows.length, 2);
    assert.equal(rows[0]!.title, 'A violated');
    assert.equal(rows[0]!.openSignals, 2);
    assert.equal(rows[0]!.totalSignals, 3);
    assert.equal(rows[1]!.title, 'B clear');
    assert.equal(rows[1]!.openSignals, 0);
    assert.equal(rows[1]!.totalSignals, 1);
  });

  it('returns an empty list for a project with no decisions', async () => {
    const { store } = await seeded();
    assert.deepEqual(await listProjectDecisions(store, 'EMPTY'), []);
  });
});

describe('project decision rows', () => {
  it('include projectKey and the derived risk band (overview rendering fix)', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const created = await registry.createDecision(PROJECT, baseDecision({ title: 'Row check', driftState: undefined as never, riskScore: undefined as never, createdAt: undefined as never }), 'acct', NOW);
    const record = await registry.getDecision(PROJECT, created.decisionId);
    await store.set(ENTITY.decision, created.key, { ...record!, riskScore: 45 });
    const rows = await listProjectDecisions(store, PROJECT);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.projectKey, PROJECT);
    assert.equal(rows[0]!.riskScore, 45);
    assert.equal(rows[0]!.riskBand, 'moderate');
  });
});
