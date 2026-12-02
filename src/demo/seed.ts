import { decisionKey, opLockKey } from '../domain/keys';
import { ENTITY, type DecisionRecord, type EvidenceRecord } from '../domain/types';
import { RegistryService } from '../registry/service';
import { SignalWriter } from '../registry/signal-writer';
import type { EntityStore } from '../storage/entity-store';

/**
 * Demo seed (clearly labelled SYNTHETIC). Loads one demo decision plus a
 * dependent one in a user-chosen project, linked to up to three of that
 * project's existing issues. Idempotent per project: reseeding returns the
 * existing decision.
 *
 * The seed creates the decision and its evidence only. Signals then arise
 * from REAL events (e.g. reopening a linked issue), which is what makes the demo an
 * honest verification rather than a staged screenshot.
 */

export const DEMO = {
  projectKey: 'PAY',
  issueKeys: ['PAY-1', 'PAY-2', 'PAY-3'] as const,
  title: 'Demo decision: PAY rollout approved (SYNTHETIC)',
  downstreamTitle: 'Demo decision: PAY phase-2 onboarding rollout (SYNTHETIC)',
} as const;

/**
 * The project and existing issues the demo is created in. Chosen by the user
 * (never fixed). The seed writes app-storage records only; it never edits
 * Jira or Confluence data. Titles embed the project key, so the PAY titles
 * are identical to earlier builds (existing PAY seeds stay idempotent).
 */
export interface DemoTarget {
  projectKey: string;
  issueKeys: readonly string[];
}

export const DEFAULT_DEMO_TARGET: DemoTarget = { projectKey: DEMO.projectKey, issueKeys: DEMO.issueKeys };

export function demoTitles(projectKey: string): { title: string; downstreamTitle: string } {
  return {
    title: `Demo decision: ${projectKey} rollout approved (SYNTHETIC)`,
    downstreamTitle: `Demo decision: ${projectKey} phase-2 onboarding rollout (SYNTHETIC)`,
  };
}

export function buildDemoSeed(now: string, target: DemoTarget = DEFAULT_DEMO_TARGET): {
  decision: Omit<DecisionRecord, 'createdAt' | 'riskScore' | 'driftState'>;
  evidence: Omit<EvidenceRecord, 'decisionId'>[];
  /** Second decision that depends on the first, so the evidence graph and impact analysis have real structure to show (section 16 scenario). */
  downstream: Omit<DecisionRecord, 'createdAt' | 'riskScore' | 'driftState'>;
} {
  const { projectKey } = target;
  const titles = demoTitles(projectKey);
  return {
    decision: {
      title: titles.title,
      description:
        `SYNTHETIC demo data for install verification. Decision: approve the ${projectKey} rollout on the stated assumptions. Safe to delete.`,
      status: 'approved',
      ownerId: 'demo',
      projectKey,
      conditions: [],
      assumptions: [
        { id: 'a-1', statement: `SYNTHETIC: ${target.issueKeys.join(', ')} stay in a done status through the rollout`, status: 'valid' },
      ],
      dependencies: [],
      expectedOutcomes: [],
    },
    evidence: target.issueKeys.map((key, i) => ({
      type: 'jira-issue' as const,
      refId: key,
      relation: 'supports' as const,
      criticality: (i === 0 ? 'critical' : i === 1 ? 'high' : 'medium') as EvidenceRecord['criticality'],
      capturedAt: now,
      projectKey,
      snapshotSummary: `SYNTHETIC: ${key} linked at seed time`,
    })),
    downstream: {
      title: titles.downstreamTitle,
      description: `SYNTHETIC demo data for install verification. Decision: start the phase-2 onboarding rollout, which depends on the approved ${projectKey} rollout decision. Safe to delete.`,
      status: 'approved',
      ownerId: 'demo',
      projectKey,
      conditions: [],
      assumptions: [
        { id: 'a-1', statement: `SYNTHETIC: the ${projectKey} rollout decision remains approved and undrifted`, status: 'valid' },
      ],
      // refId is filled in at seed time with the first decision's id.
      dependencies: [],
      expectedOutcomes: [],
    },
  };
}

async function seedDemoUnlocked(
  store: EntityStore,
  actorId: string,
  now: string,
  target: DemoTarget = DEFAULT_DEMO_TARGET,
): Promise<{ decisionId: string; created: boolean; repaired: boolean }> {
  const registry = new RegistryService(store);
  const pk = target.projectKey;
  const titles = demoTitles(pk);
  // Idempotency: a decision with the demo title already in PAY means we ran before.
  const existing = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', pk);
  const found = existing.find((r) => r.value.title === titles.title);
  if (found) {
    // Repair-in-place for installs seeded by an older build (documented
    // alternative to wiping and reseeding): backfill the persisted risk
    // breakdown and create the downstream decision if it is missing.
    const decisionId = found.key.split('#')[2]!;
    let repaired = false;
    const writer = new SignalWriter(store);
    if ((await writer.backfillRiskFactors(pk, decisionId, now)) === 'backfilled') repaired = true;
    const hasDownstream = existing.some((r) => r.value.title === titles.downstreamTitle);
    if (!hasDownstream) {
      await createDownstream(registry, decisionId, actorId, now, target);
      repaired = true;
    }
    return { decisionId, created: false, repaired };
  }
  const seed = buildDemoSeed(now, target);
  const { decisionId } = await registry.createDecision(pk, seed.decision, actorId, now);
  for (const ev of seed.evidence) {
    await registry.linkEvidence(pk, decisionId, ev, actorId, now);
  }
  // Sanity: the record must be readable back through the same store.
  const check = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(pk, decisionId));
  if (!check) throw new Error('seed verification failed: decision not readable after write');

  // Downstream decision depending on the first, so impact analysis and the
  // evidence graph show a real dependency path in the demo scenario.
  await createDownstream(registry, decisionId, actorId, now, target);
  const checkDownstream = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', pk);
  if (!checkDownstream.some((r) => r.value.title === titles.downstreamTitle)) {
    throw new Error('seed verification failed: downstream decision not readable after write');
  }
  return { decisionId, created: true, repaired: false };
}

async function createDownstream(
  registry: RegistryService,
  sourceDecisionId: string,
  actorId: string,
  now: string,
  target: DemoTarget,
): Promise<void> {
  const pk = target.projectKey;
  const downstream = {
    ...buildDemoSeed(now, target).downstream,
    dependencies: [
      { type: 'decision' as const, refId: sourceDecisionId, importance: 'critical' as const, note: `SYNTHETIC: phase 2 builds on the approved ${pk} rollout` },
    ],
  };
  await registry.createDecision(pk, downstream, actorId, now);
}

const SEED_LOCK_STALE_MS = 60_000;

/**
 * Concurrency-safe entry point. A FAIL_IF_EXISTS lock per project stops
 * parallel or repeated clicks from each passing the "not seeded yet" check
 * and creating duplicates. A loser reports the demo as already present, or
 * asks the user to retry if the winner has not finished.
 */
export async function seedDemo(
  store: EntityStore,
  actorId: string,
  now: string,
  target: DemoTarget = DEFAULT_DEMO_TARGET,
): Promise<{ decisionId: string; created: boolean; repaired: boolean }> {
  const lockKey = opLockKey('seed', target.projectKey);
  let acquired = await store.set(ENTITY.opLock, lockKey, { name: 'seed', createdAt: now }, { failIfExists: true });
  if (acquired === 'skipped') {
    const lock = await store.get<{ createdAt: string }>(ENTITY.opLock, lockKey);
    if (lock && Date.parse(now) - Date.parse(lock.createdAt) >= SEED_LOCK_STALE_MS) {
      await store.delete(ENTITY.opLock, lockKey); // abandoned by a crashed invocation
      acquired = await store.set(ENTITY.opLock, lockKey, { name: 'seed', createdAt: now }, { failIfExists: true });
    }
  }
  if (acquired === 'skipped') {
    const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', target.projectKey);
    const found = rows.find((r) => r.value.title === demoTitles(target.projectKey).title);
    if (found) return { decisionId: found.key.split('#')[2]!, created: false, repaired: false };
    throw new Error('Demo data is already being created. Wait a few seconds and press the button again.');
  }
  try {
    return await seedDemoUnlocked(store, actorId, now, target);
  } finally {
    await store.delete(ENTITY.opLock, lockKey);
  }
}
