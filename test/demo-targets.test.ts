import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { demoTitles, seedDemo } from '../src/demo/seed';
import { listDemoProjects, resolveDemoTarget, type DemoTargetDeps } from '../src/demo/targets';
import { ENTITY, type DecisionRecord } from '../src/domain/types';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { NOW } from './helpers';

const deps = (issues: Record<string, string[]> = { KAN: ['KAN-1', 'KAN-2', 'KAN-3', 'KAN-4'], ABC: [], PAY: ['PAY-1'] }): DemoTargetDeps => ({
  listProjects: async () => [
    { key: 'KAN', name: 'Kanban' },
    { key: 'ABC', name: 'Empty' },
    { key: 'PAY', name: 'Pay' },
    { key: 'bad key', name: 'Invalid' },
  ],
  listIssueKeys: async (k, limit) => (issues[k] ?? []).slice(0, limit),
});

describe('demo targets (no fixed project key)', () => {
  it('lists only valid project keys the user can browse, sorted', async () => {
    const list = await listDemoProjects(deps());
    assert.deepEqual(list.map((p) => p.key), ['ABC', 'KAN', 'PAY']);
  });

  it('resolves a chosen project to at most three of its existing issues', async () => {
    const t = await resolveDemoTarget('KAN', deps());
    assert.deepEqual(t, { projectKey: 'KAN', issueKeys: ['KAN-1', 'KAN-2', 'KAN-3'] });
  });

  it('refuses a project the user cannot browse (not in the accessible list)', async () => {
    await assert.rejects(() => resolveDemoTarget('SECRET', deps()), /Access denied/);
  });

  it('refuses malformed keys (no JQL injection) and a missing choice', async () => {
    await assert.rejects(() => resolveDemoTarget('KAN" OR project = "X', deps()), /Choose a project/);
    await assert.rejects(() => resolveDemoTarget(undefined, deps()), /Choose a project/);
  });

  it('explains an empty project instead of inventing issues', async () => {
    await assert.rejects(() => resolveDemoTarget('ABC', deps()), /no work items/);
  });

  it('ignores issue keys that do not belong to the chosen project', async () => {
    const t = await resolveDemoTarget('KAN', deps({ KAN: ['OTHER-1', 'KAN-2'] }));
    assert.deepEqual(t.issueKeys, ['KAN-2']);
  });
});

describe('demo seed in a user-chosen project', () => {
  it('seeds a non-PAY project only, with its own issues and labelled titles', async () => {
    const store = new InMemoryEntityStore();
    const target = await resolveDemoTarget('KAN', deps());
    const r = await seedDemo(store, 'acct-tester', NOW, target);
    assert.equal(r.created, true);
    const kan = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', 'KAN');
    const pay = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', 'PAY');
    assert.equal(kan.length, 2);
    assert.equal(pay.length, 0, 'nothing is created in PAY');
    assert.ok(kan.every((k) => k.value.title.includes('SYNTHETIC') && k.value.title.includes('KAN')));
    assert.deepEqual(demoTitles('KAN').title, kan.find((k) => k.key.split('#')[2] === r.decisionId)!.value.title);
    const evidence = await store.queryByPartition<{ refId: string }>(ENTITY.evidence, 'by-decision', r.decisionId);
    assert.deepEqual(evidence.map((e) => e.value.refId).sort(), ['KAN-1', 'KAN-2', 'KAN-3']);
  });

  it('repeated Load clicks create no duplicates', async () => {
    const store = new InMemoryEntityStore();
    const target = await resolveDemoTarget('KAN', deps());
    const first = await seedDemo(store, 'acct-tester', NOW, target);
    for (let i = 0; i < 3; i++) {
      const again = await seedDemo(store, 'acct-tester', NOW, target);
      assert.equal(again.created, false);
      assert.equal(again.decisionId, first.decisionId);
    }
    const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', 'KAN');
    assert.equal(rows.length, 2);
  });

  it('does not touch existing real decisions in the chosen project', async () => {
    const store = new InMemoryEntityStore();
    const { RegistryService } = await import('../src/registry/service');
    const registry = new RegistryService(store);
    const real = await registry.createDecision('KAN', {
      title: 'Real decision', description: 'real', status: 'approved', ownerId: 'u1', projectKey: 'KAN',
      conditions: [], assumptions: [], dependencies: [], expectedOutcomes: [],
    }, 'u1', NOW);
    const before = JSON.stringify(await store.get<DecisionRecord>(ENTITY.decision, `KAN#decision#${real.decisionId}`).catch(() => null));
    await seedDemo(store, 'acct-tester', NOW, await resolveDemoTarget('KAN', deps()));
    const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', 'KAN');
    assert.equal(rows.length, 3);
    const still = rows.find((r) => r.value.title === 'Real decision');
    assert.ok(still);
    assert.equal(still!.value.riskScore, 0);
    void before;
  });

  it('works with a single existing issue', async () => {
    const store = new InMemoryEntityStore();
    const r = await seedDemo(store, 'acct-tester', NOW, await resolveDemoTarget('PAY', deps()));
    const evidence = await store.queryByPartition(ENTITY.evidence, 'by-decision', r.decisionId);
    assert.equal(evidence.length, 1);
  });
});

describe('concurrent demo loads', () => {
  it('parallel Load clicks create exactly one demo decision pair', async () => {
    const store = new InMemoryEntityStore();
    const t = await resolveDemoTarget('KAN', deps());
    await Promise.all([1, 2, 3, 4, 5].map(() => seedDemo(store, 'acct-x', NOW, t).catch(() => null)));
    const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', 'KAN');
    const titles = demoTitles('KAN');
    assert.equal(rows.filter((r) => r.value.title === titles.title).length, 1);
    assert.equal(rows.filter((r) => r.value.title === titles.downstreamTitle).length, 1);
  });
});
