import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApprovalService } from '../src/approval/service';
import { appendDecisionAudit } from '../src/audit/writer';
import { DEFAULT_CONFIG } from '../src/domain/config';
import { ENTITY, type DriftSignalRecord, type ReviewRecord } from '../src/domain/types';
import { decisionKey, opLockKey, reviewKey, signalKey } from '../src/domain/keys';
import { RegistryService } from '../src/registry/service';
import { verifyChain } from '../src/audit/chain';
import { InMemoryEntityStore } from '../src/storage/memory-store';
import { baseDecision, NOW, PROJECT } from './helpers';

const MANAGER = 'acct-mgr';
const config = { ...DEFAULT_CONFIG, managersByProject: { [PROJECT]: [MANAGER] } };
const getConfig = async () => config;

async function seedSignal(store: InMemoryEntityStore, decisionId: string, signalId: string) {
  await store.set(ENTITY.driftSignal, signalKey(decisionId, signalId), {
    decisionId,
    ruleId: 'R-REOPEN',
    severity: 'critical',
    kind: 'confirmed',
    state: 'open',
    detectedAt: NOW,
    summary: 'SEC-42 reopened',
    detailsRef: 'none',
  } satisfies DriftSignalRecord);
}

describe('audit chain under concurrency (section 12)', () => {
  it('parallel appends never fork or drop the chain', async () => {
    const store = new InMemoryEntityStore();
    const decisionId = 'd-conc';
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        appendDecisionAudit(store, {
          decisionId,
          at: NOW,
          actorId: 'app',
          action: 'updated',
          field: `f${i}`,
          summary: `concurrent write ${i}`,
        }),
      ),
    );
    const registry = new RegistryService(store);
    const chain = await registry.getAuditChain(decisionId);
    assert.equal(chain.length, 8);
    const verification = verifyChain(chain);
    assert.equal(verification.ok, true, verification.problems.join('; '));
  });

  it('parallel registry mutations both land in the chain', async () => {
    const store = new InMemoryEntityStore();
    const registry = new RegistryService(store);
    const { decisionId } = await registry.createDecision(PROJECT, baseDecision({ createdAt: undefined as never }), 'acct-1', NOW);
    await Promise.all([
      registry.updateAssumptions(PROJECT, decisionId, [{ id: 'a', statement: 'one', status: 'valid' }], 'acct-1', NOW),
      registry.linkEvidence(PROJECT, decisionId, {
        type: 'jira-issue', refId: 'SEC-9', relation: 'supports', criticality: 'low', capturedAt: NOW, projectKey: PROJECT,
      }, 'acct-1', NOW),
    ]);
    const chain = await registry.getAuditChain(decisionId);
    assert.equal(chain.length, 3);
    assert.equal(verifyChain(chain).ok, true);
  });
});

describe('confirm concurrency and recovery (section 12)', () => {
  async function setup() {
    const store = new InMemoryEntityStore();
    const approval = new ApprovalService(store, getConfig);
    const decisionId = 'd-conf';
    const signalId = 'sig-conf';
    await store.set(ENTITY.decision, decisionKey(PROJECT, decisionId), baseDecision());
    await seedSignal(store, decisionId, signalId);
    await approval.requestApproval(PROJECT, decisionId, signalId, { actorId: 'acct-req', now: NOW });
    return { store, approval, decisionId, signalId };
  }

  it('two overlapping confirms create exactly one Jira issue', async () => {
    const { store, approval, decisionId, signalId } = await setup();
    let created = 0;
    const createIssue = async () => {
      created += 1;
      return { issueKey: `${PROJECT}-100` };
    };
    const results = await Promise.allSettled([
      approval.confirm(PROJECT, decisionId, signalId, { actorId: MANAGER, now: NOW }, createIssue),
      approval.confirm(PROJECT, decisionId, signalId, { actorId: MANAGER, now: NOW }, createIssue),
    ]);
    const succeeded = results.filter((r) => r.status === 'fulfilled');
    assert.equal(succeeded.length, 1, JSON.stringify(results));
    assert.equal(created, 1);
    const review = await store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
    assert.equal(review!.state, 'open');
    assert.equal(review!.jiraIssueKey, `${PROJECT}-100`);
  });

  it('adopts an orphaned Jira issue instead of creating a duplicate', async () => {
    const { store, approval, decisionId, signalId } = await setup();
    // Simulate a crash after issue creation but before state persistence.
    await store.set(ENTITY.opLock, opLockKey('confirm', signalId), {
      name: 'confirm',
      createdAt: NOW,
      payload: { issueKey: `${PROJECT}-77` },
    });
    let createCalls = 0;
    const { issueKey } = await approval.confirm(PROJECT, decisionId, signalId, { actorId: MANAGER, now: NOW }, async () => {
      createCalls += 1;
      return { issueKey: `${PROJECT}-100` };
    });
    assert.equal(createCalls, 0, 'must not create a second issue');
    assert.equal(issueKey, `${PROJECT}-77`);
    const review = await store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
    assert.equal(review!.jiraIssueKey, `${PROJECT}-77`);
    // Lock cleaned up after success.
    assert.equal(await store.get(ENTITY.opLock, opLockKey('confirm', signalId)), null);
  });

  it('releases the lock when Jira issue creation fails, so a retry works', async () => {
    const { approval, decisionId, signalId } = await setup();
    await assert.rejects(
      approval.confirm(PROJECT, decisionId, signalId, { actorId: MANAGER, now: NOW }, async () => {
        throw new Error('jira unavailable');
      }),
      /jira unavailable/,
    );
    const { issueKey } = await approval.confirm(PROJECT, decisionId, signalId, { actorId: MANAGER, now: NOW }, async () => ({
      issueKey: `${PROJECT}-101`,
    }));
    assert.equal(issueKey, `${PROJECT}-101`);
  });

  it('rejects confirm while another confirmation holds a fresh lock', async () => {
    const { store, approval, decisionId, signalId } = await setup();
    await store.set(ENTITY.opLock, opLockKey('confirm', signalId), { name: 'confirm', createdAt: NOW });
    await assert.rejects(
      approval.confirm(PROJECT, decisionId, signalId, { actorId: MANAGER, now: NOW }, async () => ({ issueKey: 'X-1' })),
      /already in progress/,
    );
  });

  it('reclaims a stale issueless lock', async () => {
    const { store, approval, decisionId, signalId } = await setup();
    await store.set(ENTITY.opLock, opLockKey('confirm', signalId), {
      name: 'confirm',
      createdAt: '2026-12-10T10:00:00.000Z', // hours before NOW
    });
    const { issueKey } = await approval.confirm(PROJECT, decisionId, signalId, { actorId: MANAGER, now: NOW }, async () => ({
      issueKey: `${PROJECT}-102`,
    }));
    assert.equal(issueKey, `${PROJECT}-102`);
  });
});
