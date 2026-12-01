import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApprovalService } from '../src/approval/service';
import { DEFAULT_CONFIG } from '../src/domain/config';
import { signalKey } from '../src/domain/keys';
import { ENTITY, type DriftConfig, type DriftSignalRecord } from '../src/domain/types';
import { buildIssuePanelModel } from '../src/panels/model';
import { resolveIssuePanel } from '../src/panels/resolver';
import { RegistryService } from '../src/registry/service';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, NOW, PROJECT } from './helpers';

const MANAGER = 'acct-manager';
const ADMIN = 'acct-site-admin';
const STRANGER = 'acct-stranger';

const config: DriftConfig = {
  ...DEFAULT_CONFIG,
  watchedProjects: [PROJECT],
  managersByProject: { [PROJECT]: [MANAGER] },
};

async function seeded() {
  const store = new InMemoryEntityStore();
  const registry = new RegistryService(store);
  const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-owner', NOW);
  await registry.linkEvidence(
    PROJECT,
    decisionId,
    { type: 'jira-issue', refId: 'SEC-42', relation: 'supports', criticality: 'critical', capturedAt: NOW, projectKey: PROJECT },
    'acct-owner',
    NOW,
  );
  const mkSignal = async (fingerprint: string, severity: DriftSignalRecord['severity'], detectedAt: string) => {
    const signal: DriftSignalRecord = {
      decisionId,
      ruleId: 'R-REOPEN',
      severity,
      kind: 'confirmed',
      state: 'open',
      detectedAt,
      summary: `signal ${fingerprint}`,
      detailsRef: 'none',
    };
    await store.set(ENTITY.driftSignal, signalKey(decisionId, fingerprint), signal);
  };
  await mkSignal('fp-low-old', 'low', '2026-12-01T00:00:00.000Z');
  await mkSignal('fp-crit-new', 'critical', '2026-12-09T00:00:00.000Z');
  return { store, registry, decisionId };
}

describe('issue panel resolver', () => {
  it('resolves the decision and its signals from the viewed issue key', async () => {
    const { store } = await seeded();
    const model = await resolveIssuePanel(store, () => config, {
      issueKey: 'SEC-42',
      projectKey: PROJECT,
      actorId: MANAGER,
      siteAdminIds: [ADMIN],
    });
    assert.equal(model.empty, false);
    assert.equal(model.sections.length, 1);
    const section = model.sections[0]!;
    assert.equal(section.title, 'Approve v2.4 release');
    assert.equal(section.rows.length, 2);
    // critical first, then by recency
    assert.equal(section.rows[0]!.severity, 'critical');
    assert.equal(section.rows[1]!.severity, 'low');
  });

  it('marks a manager as able to act and a stranger as read-only', async () => {
    const { store } = await seeded();
    const managerModel = await resolveIssuePanel(store, () => config, { issueKey: 'SEC-42', projectKey: PROJECT, actorId: MANAGER, siteAdminIds: [ADMIN] });
    assert.equal(managerModel.actorCanAct, true);
    const strangerModel = await resolveIssuePanel(store, () => config, { issueKey: 'SEC-42', projectKey: PROJECT, actorId: STRANGER, siteAdminIds: [ADMIN] });
    assert.equal(strangerModel.actorCanAct, false);
  });

  it('shows the review state on each signal', async () => {
    const { store, decisionId } = await seeded();
    const approval = new ApprovalService(store, () => config);
    await approval.requestApproval(PROJECT, decisionId, 'fp-crit-new', { actorId: 'acct-owner', siteAdminIds: [ADMIN], now: NOW });
    const model = await resolveIssuePanel(store, () => config, { issueKey: 'SEC-42', projectKey: PROJECT, actorId: MANAGER, siteAdminIds: [ADMIN] });
    const rows = model.sections[0]!.rows;
    assert.equal(rows.find((r) => r.signalId === 'fp-crit-new')!.reviewState, 'awaiting-manager');
    assert.equal(rows.find((r) => r.signalId === 'fp-low-old')!.reviewState, 'none');
  });

  it('returns the empty model for an unlinked issue', async () => {
    const { store } = await seeded();
    const model = await resolveIssuePanel(store, () => config, { issueKey: 'UNRELATED-9', projectKey: PROJECT, actorId: MANAGER, siteAdminIds: [ADMIN] });
    assert.equal(model.empty, true);
    assert.equal(model.sections.length, 0);
    assert.equal(model.routedTo, null);
  });
});

describe('panel model shaping', () => {
  it('sorts sections violated-first and rows by severity then recency', () => {
    const model = buildIssuePanelModel({
      issueKey: 'SEC-42',
      projectKey: PROJECT,
      actorCanAct: true,
      routedTo: 'manager',
      decisions: [
        {
          decisionId: 'd-clear',
          decision: baseDecision({ title: 'Clear decision', driftState: 'clear', riskScore: 10 }),
          signals: [],
        },
        {
          decisionId: 'd-violated',
          decision: baseDecision({ title: 'Violated decision', driftState: 'violated', riskScore: 80 }),
          signals: [
            {
              signalId: 's1',
              signal: { decisionId: 'd-violated', ruleId: 'R-STALE', severity: 'low', kind: 'potential', state: 'open', detectedAt: '2026-12-09T00:00:00.000Z', summary: 'stale', detailsRef: 'none' },
              reviewState: 'none',
            },
            {
              signalId: 's2',
              signal: { decisionId: 'd-violated', ruleId: 'R-REOPEN', severity: 'high', kind: 'confirmed', state: 'open', detectedAt: '2026-12-08T00:00:00.000Z', summary: 'reopened', detailsRef: 'none' },
              reviewState: 'awaiting-manager',
            },
          ],
        },
      ],
    });
    assert.equal(model.sections[0]!.decisionId, 'd-violated');
    assert.equal(model.sections[0]!.tone, 'red');
    assert.equal(model.sections[1]!.tone, 'green');
    assert.deepEqual(model.sections[0]!.rows.map((r) => r.signalId), ['s2', 's1']);
  });
});
