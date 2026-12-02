import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApprovalService } from '../src/approval/service';
import { DEFAULT_CONFIG } from '../src/domain/config';
import { ENTITY, type DriftSignalRecord, type EvidenceRecord } from '../src/domain/types';
import { decisionKey, reviewKey, signalKey } from '../src/domain/keys';
import { buildDecisionGraph, buildProjectGraph } from '../src/registry/graph';
import { analyzeImpact } from '../src/registry/impact';
import { buildTimeline } from '../src/registry/timeline';
import { RegistryService } from '../src/registry/service';
import { SignalWriter } from '../src/registry/signal-writer';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, baseEvidence, NOW, PROJECT } from './helpers';

const MANAGER = 'acct-mgr';
const config = { ...DEFAULT_CONFIG, managersByProject: { [PROJECT]: [MANAGER] } };
const getConfig = async () => config;

async function makeDecision(store: InMemoryEntityStore, title: string, overrides = {}) {
  const registry = new RegistryService(store);
  const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ title, createdAt: undefined as never, ...overrides }), 'acct-1', NOW);
  return decisionId;
}

describe('evidence graph (section 4)', () => {
  it('builds the full node/edge model from stored data', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const depId = await makeDecision(store, 'Upstream decision');
    const decisionId = await makeDecision(store, 'Main decision', {
      assumptions: [{ id: 'a1', statement: 'Capacity holds', status: 'valid' }],
      dependencies: [
        { type: 'decision', refId: depId, importance: 'critical' },
        { type: 'jira-issue', refId: 'SEC-1', importance: 'blocker' },
      ],
    });
    await registry.linkEvidence(PROJECT, decisionId, baseEvidence({ capturedAt: NOW }), 'acct-1', NOW);
    await registry.linkEvidence(PROJECT, decisionId, baseEvidence({ type: 'confluence-page', refId: '65686', relation: 'contradicts' }), 'acct-1', NOW);
    await new SignalWriter(store).writeFindings(PROJECT, decisionId, [{ ruleId: 'R-REOPEN', decisionId, severity: 'critical' as const, kind: 'confirmed' as const, summary: 'SEC-42 reopened', details: {}, changeSeverity: 1, fingerprint: 'fp1' }], NOW);
    const approval = new ApprovalService(store, getConfig);
    await approval.requestApproval(PROJECT, decisionId, 'fp1', { actorId: 'acct-req', now: NOW });
    await approval.confirm(PROJECT, decisionId, 'fp1', { actorId: MANAGER, now: NOW }, async () => ({ issueKey: 'PROJ-55' }));

    const graph = await buildDecisionGraph(store, PROJECT, decisionId);
    const kinds = graph.nodes.map((n) => n.kind);
    for (const k of ['decision', 'assumption', 'jira-issue', 'confluence-page', 'signal', 'review']) {
      assert.ok(kinds.includes(k as never), `missing node kind ${k}`);
    }
    const decisionNode = graph.nodes.find((n) => n.id === `decision:${decisionId}`)!;
    assert.equal(decisionNode.health, 'confirmed'); // violated after confirmed signal
    const signalNode = graph.nodes.find((n) => n.kind === 'signal')!;
    assert.equal(signalNode.health, 'confirmed');
    const reviewNode = graph.nodes.find((n) => n.kind === 'review')!;
    assert.deepEqual(reviewNode.sourceRef, { type: 'jira-issue', id: 'PROJ-55' });
    // supports and contradicts edges both present
    assert.ok(graph.edges.some((e) => e.kind === 'supports'));
    assert.ok(graph.edges.some((e) => e.kind === 'contradicts'));
    assert.ok(graph.edges.some((e) => e.kind === 'depends-on'));
    assert.ok(graph.edges.some((e) => e.kind === 'rests-on'));
    assert.ok(graph.edges.some((e) => e.kind === 'triggered'));
    assert.ok(graph.edges.some((e) => e.kind === 'reviews'));
  });

  it('project graph shows decisions and inter-decision dependencies', async () => {
    const store = new InMemoryEntityStore();
    const depId = await makeDecision(store, 'Base');
    const mainId = await makeDecision(store, 'Dependent', {
      dependencies: [{ type: 'decision', refId: depId, importance: 'normal' }],
    });
    const graph = await buildProjectGraph(store, PROJECT);
    assert.equal(graph.nodes.filter((n) => n.kind === 'decision').length, 2);
    assert.ok(graph.edges.some((e) => e.from === `decision:${mainId}` && e.to === `decision:${depId}` && e.kind === 'depends-on'));
  });
});

describe('impact analysis (section 5)', () => {
  it('finds direct and indirect dependents with paths, cycle-safe', async () => {
    const store = new InMemoryEntityStore();
    const a = await makeDecision(store, 'A source');
    const b = await makeDecision(store, 'B direct', { dependencies: [{ type: 'decision', refId: a, importance: 'blocker' }] });
    const c = await makeDecision(store, 'C indirect', { dependencies: [{ type: 'decision', refId: b, importance: 'normal' }] });
    const d = await makeDecision(store, 'D direct', { dependencies: [{ type: 'decision', refId: a, importance: 'critical' }] });
    // Cycle: A depends on C. Traversal must still terminate.
    const registry = new RegistryService(store);
    await store.set(ENTITY.decision, decisionKey(PROJECT, a), baseDecision({
      title: 'A source',
      dependencies: [{ type: 'decision', refId: c, importance: 'normal' }],
    }));

    const impact = await analyzeImpact(store, PROJECT, a);
    assert.deepEqual(impact.direct.map((x) => x.title).sort(), ['B direct', 'D direct']);
    assert.deepEqual(impact.indirect.map((x) => x.title), ['C indirect']);
    const bImpact = impact.direct.find((x) => x.decisionId === b)!;
    assert.deepEqual(bImpact.path, [a, b]);
    assert.equal(bImpact.viaImportance, 'blocker');
    const cImpact = impact.indirect.find((x) => x.decisionId === c)!;
    assert.deepEqual(cImpact.path, [a, b, c]);
    assert.deepEqual(impact.affectedProjects, [PROJECT]);
  });

  it('reports stored risk posture, nothing inferred', async () => {
    const store = new InMemoryEntityStore();
    const a = await makeDecision(store, 'A');
    await makeDecision(store, 'B', { dependencies: [{ type: 'decision', refId: a, importance: 'normal' }] });
    const impact = await analyzeImpact(store, PROJECT, a);
    assert.equal(impact.direct[0]!.riskScore, 0);
    assert.equal(impact.direct[0]!.driftState, 'clear');
    assert.equal(impact.direct[0]!.openSignalCount, 0);
  });
});

describe('decision timeline (section 6)', () => {
  it('assembles the full workflow chronologically with source refs', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-1', '2026-12-01T09:00:00.000Z');
    await registry.linkEvidence(PROJECT, decisionId, baseEvidence({ capturedAt: NOW }), 'acct-1', '2026-12-01T09:05:00.000Z');
    await new SignalWriter(store).writeFindings(PROJECT, decisionId, [{ ruleId: 'R-REOPEN', decisionId, severity: 'critical' as const, kind: 'confirmed' as const, summary: 'SEC-42 reopened', details: {}, changeSeverity: 1, fingerprint: 'fp1' }], '2026-12-02T10:00:00.000Z');
    const approval = new ApprovalService(store, getConfig);
    await approval.requestApproval(PROJECT, decisionId, 'fp1', { actorId: 'acct-req', now: '2026-12-02T10:01:00.000Z' });
    await approval.confirm(PROJECT, decisionId, 'fp1', { actorId: MANAGER, now: '2026-12-02T10:02:00.000Z' }, async () => ({ issueKey: 'PROJ-56' }));
    await approval.close(PROJECT, decisionId, 'fp1', { actorId: MANAGER, now: '2026-12-03T09:00:00.000Z' });

    const timeline = await buildTimeline(store, PROJECT, decisionId);
    const types = timeline.map((e) => e.type);
    assert.deepEqual(types, [
      'created',
      'evidence-linked',
      'signal-raised',
      'risk-recalculated',
      'review-requested',
      'review-confirmed',
      'verdict-recorded',
      'risk-recalculated',
      'risk-recalculated',
    ]);
    // Chronological order
    const ats = timeline.map((e) => e.at);
    assert.deepEqual(ats, [...ats].sort());
    // The confirm event links to the Jira review issue.
    const confirmEvent = timeline.find((e) => e.type === 'review-confirmed')!;
    assert.deepEqual(confirmEvent.sourceRef, { type: 'jira-issue', id: 'PROJ-56' });
    // The risk event explains the change.
    const riskEvent = timeline.find((e) => e.type === 'risk-recalculated')!;
    assert.match(riskEvent.summary, /0 -> 46/);
  });
});
