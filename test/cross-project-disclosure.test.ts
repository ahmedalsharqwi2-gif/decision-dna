import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decisionKey } from '../src/domain/keys';
import { ENTITY } from '../src/domain/types';
import { buildOverviewDiagnostics } from '../src/forge/overview-diagnostics';
import { analyzeImpact } from '../src/registry/impact';
import { SignalWriter } from '../src/registry/signal-writer';
import { getDecisionsForReview, getImpactedDecisions } from '../src/rovo/actions';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, NOW } from './helpers';

/**
 * Cross-project disclosure (directive section 11).
 *
 * Forge app storage is tenant-wide; every read path has to enforce the
 * caller's Jira project permissions itself. These tests pin the three read
 * paths that used to hand one project's data to a user who can browse another:
 * the Rovo review queue (its citations), the global overview diagnostics, and
 * impact analysis (which walks dependency edges across projects).
 */

const VISIBLE = 'PAY';
const HIDDEN = 'KAN';
const HIDDEN_TITLE = 'Hidden project decision title';

function finding(decisionId: string, fingerprint: string) {
  return {
    ruleId: 'R-REOPEN',
    kind: 'confirmed' as const,
    severity: 'critical' as const,
    decisionId,
    summary: `drift summary for ${decisionId}`,
    details: {},
    changeSeverity: 1,
    fingerprint,
  };
}

async function seedTwoProjects(store: InMemoryEntityStore) {
  const visibleId = 'd-visible';
  const hiddenId = 'd-hidden';
  await store.set(ENTITY.decision, decisionKey(VISIBLE, visibleId), baseDecision({ title: 'Visible decision', projectKey: VISIBLE }));
  await store.set(ENTITY.decision, decisionKey(HIDDEN, hiddenId), baseDecision({ title: HIDDEN_TITLE, projectKey: HIDDEN }));
  const writer = new SignalWriter(store);
  await writer.writeFindings(VISIBLE, visibleId, [finding(visibleId, 'fp-visible')], NOW);
  await writer.writeFindings(HIDDEN, hiddenId, [finding(hiddenId, 'fp-hidden')], NOW);
  return { visibleId, hiddenId };
}

describe('cross-project disclosure', () => {
  it('decisionsForReview cites only decisions in projects the caller can browse', async () => {
    const store = new InMemoryEntityStore();
    await seedTwoProjects(store);
    const result = await getDecisionsForReview(store, undefined, new Set([VISIBLE]));
    const data = result.data as { decisionsRequiringReview: { projectKey: string }[] };
    assert.deepEqual(data.decisionsRequiringReview.map((d) => d.projectKey), [VISIBLE]);
    const leaked = result.citations.filter(
      (c) => c.id.startsWith(`${HIDDEN}/`) || c.id.startsWith(`${HIDDEN}-`) || c.label.includes(HIDDEN_TITLE),
    );
    assert.deepEqual(leaked, [], `citations disclosed a project the caller cannot browse: ${JSON.stringify(leaked)}`);
  });

  it('analyzeImpact neither discloses nor traverses through an inaccessible project', async () => {
    const store = new InMemoryEntityStore();
    const source = 'd-source';
    const hidden = 'd-hidden';
    const downstream = 'd-downstream';
    await store.set(ENTITY.decision, decisionKey(VISIBLE, source), baseDecision({ title: 'Source decision', projectKey: VISIBLE }));
    await store.set(
      ENTITY.decision,
      decisionKey(HIDDEN, hidden),
      baseDecision({ title: HIDDEN_TITLE, projectKey: HIDDEN, dependencies: [{ type: 'decision', refId: source, importance: 'critical' }] }),
    );
    await store.set(
      ENTITY.decision,
      decisionKey(VISIBLE, downstream),
      baseDecision({ title: 'Downstream decision', projectKey: VISIBLE, dependencies: [{ type: 'decision', refId: hidden, importance: 'normal' }] }),
    );

    const impact = await analyzeImpact(store, VISIBLE, source, new Set([VISIBLE]));
    assert.deepEqual([...impact.direct, ...impact.indirect], []);
    assert.deepEqual(impact.affectedProjects, []);
  });

  it('analyzeImpact still reports impact inside the projects the caller can browse', async () => {
    const store = new InMemoryEntityStore();
    const source = 'd-source';
    const hidden = 'd-hidden';
    const downstream = 'd-downstream';
    await store.set(ENTITY.decision, decisionKey(VISIBLE, source), baseDecision({ title: 'Source decision', projectKey: VISIBLE }));
    await store.set(
      ENTITY.decision,
      decisionKey(HIDDEN, hidden),
      baseDecision({ title: HIDDEN_TITLE, projectKey: HIDDEN, dependencies: [{ type: 'decision', refId: source, importance: 'critical' }] }),
    );
    await store.set(
      ENTITY.decision,
      decisionKey(VISIBLE, downstream),
      baseDecision({ title: 'Downstream decision', projectKey: VISIBLE, dependencies: [{ type: 'decision', refId: hidden, importance: 'normal' }] }),
    );

    const impact = await analyzeImpact(store, VISIBLE, source, new Set([VISIBLE, HIDDEN]));
    assert.deepEqual(impact.direct.map((d) => d.projectKey), [HIDDEN]);
    assert.deepEqual(impact.indirect.map((d) => d.projectKey), [VISIBLE]);
    assert.deepEqual(impact.affectedProjects.sort(), [HIDDEN, VISIBLE].sort());
  });

  it('impactedDecisions citations stop at the caller project boundary', async () => {
    const store = new InMemoryEntityStore();
    const source = 'd-source';
    const hidden = 'd-hidden';
    await store.set(ENTITY.decision, decisionKey(VISIBLE, source), baseDecision({ title: 'Source decision', projectKey: VISIBLE }));
    await store.set(
      ENTITY.decision,
      decisionKey(HIDDEN, hidden),
      baseDecision({ title: HIDDEN_TITLE, projectKey: HIDDEN, dependencies: [{ type: 'decision', refId: source, importance: 'critical' }] }),
    );

    const result = await getImpactedDecisions(store, VISIBLE, source, new Set([VISIBLE]));
    assert.deepEqual(result.citations.map((c) => c.id), [`${VISIBLE}/${source}`]);
  });

  it('overview diagnostics never carry a project key', () => {
    const checks = [
      { key: VISIBLE, outcome: 'allowed' as const },
      { key: HIDDEN, outcome: 'denied' as const },
      { key: 'EO', outcome: 'error' as const },
    ];
    const diagnostics = buildOverviewDiagnostics(checks, { stored: 7, returned: 2 });
    const json = JSON.stringify(diagnostics);
    for (const key of [VISIBLE, HIDDEN, 'EO']) {
      assert.equal(json.includes(key), false, `diagnostics disclosed project key ${key}`);
    }
    assert.equal(diagnostics.returnedDecisions, 2);
    assert.equal(diagnostics.projectsChecked, 3);
  });
});
