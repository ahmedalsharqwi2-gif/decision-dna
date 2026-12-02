import { decisionKey } from '../domain/keys';
import { ENTITY, type DecisionRecord, type EvidenceRecord } from '../domain/types';
import { RegistryService } from '../registry/service';
import { SignalWriter } from '../registry/signal-writer';
import type { EntityStore } from '../storage/entity-store';

/**
 * Demo seed (clearly labelled SYNTHETIC). Loads one demo decision for
 * project PAY, linked to Jira issues PAY-1..3 and Confluence page 65686
 * (space DEC). Idempotent: reseeding returns the existing decision.
 *
 * The seed creates the decision and its evidence only. Signals then arise
 * from REAL events (e.g. reopening PAY-1), which is what makes the demo an
 * honest verification rather than a staged screenshot.
 */

export const DEMO = {
  projectKey: 'PAY',
  spaceKey: 'DEC',
  sourcePageId: '65686',
  issueKeys: ['PAY-1', 'PAY-2', 'PAY-3'] as const,
  title: 'Demo decision: PAY rollout approved (SYNTHETIC)',
  downstreamTitle: 'Demo decision: PAY phase-2 onboarding rollout (SYNTHETIC)',
} as const;

export function buildDemoSeed(now: string): {
  decision: Omit<DecisionRecord, 'createdAt' | 'riskScore' | 'driftState'>;
  evidence: Omit<EvidenceRecord, 'decisionId'>[];
  /** Second decision that depends on the first, so the evidence graph and impact analysis have real structure to show (section 16 scenario). */
  downstream: Omit<DecisionRecord, 'createdAt' | 'riskScore' | 'driftState'>;
} {
  return {
    decision: {
      title: DEMO.title,
      description:
        'SYNTHETIC demo data for install verification. Decision: approve the PAY rollout on the stated assumptions. Safe to delete.',
      status: 'approved',
      ownerId: 'demo',
      projectKey: DEMO.projectKey,
      sourcePageId: DEMO.sourcePageId,
      conditions: [],
      assumptions: [
        { id: 'a-1', statement: 'SYNTHETIC: PAY-1, PAY-2 and PAY-3 stay in a done status through the rollout', status: 'valid' },
        { id: 'a-2', statement: 'SYNTHETIC: the DEC space page 65686 remains the decision record', status: 'valid' },
      ],
      dependencies: [],
      expectedOutcomes: [],
    },
    evidence: DEMO.issueKeys.map((key, i) => ({
      type: 'jira-issue' as const,
      refId: key,
      relation: 'supports' as const,
      criticality: (i === 0 ? 'critical' : i === 1 ? 'high' : 'medium') as EvidenceRecord['criticality'],
      capturedAt: now,
      projectKey: DEMO.projectKey,
      snapshotSummary: `SYNTHETIC: ${key} linked at seed time`,
    })),
    downstream: {
      title: DEMO.downstreamTitle,
      description:
        'SYNTHETIC demo data for install verification. Decision: start the phase-2 onboarding rollout, which depends on the approved PAY rollout decision. Safe to delete.',
      status: 'approved',
      ownerId: 'demo',
      projectKey: DEMO.projectKey,
      conditions: [],
      assumptions: [
        { id: 'a-1', statement: 'SYNTHETIC: the PAY rollout decision remains approved and undrifted', status: 'valid' },
      ],
      // refId is filled in at seed time with the first decision's id.
      dependencies: [],
      expectedOutcomes: [],
    },
  };
}

export async function seedDemo(
  store: EntityStore,
  actorId: string,
  now: string,
): Promise<{ decisionId: string; created: boolean; repaired: boolean }> {
  const registry = new RegistryService(store);
  // Idempotency: a decision with the demo title already in PAY means we ran before.
  const existing = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', DEMO.projectKey);
  const found = existing.find((r) => r.value.title === DEMO.title);
  if (found) {
    // Repair-in-place for installs seeded by an older build (documented
    // alternative to wiping and reseeding): backfill the persisted risk
    // breakdown and create the downstream decision if it is missing.
    const decisionId = found.key.split('#')[2]!;
    let repaired = false;
    const writer = new SignalWriter(store);
    if ((await writer.backfillRiskFactors(DEMO.projectKey, decisionId, now)) === 'backfilled') repaired = true;
    const hasDownstream = existing.some((r) => r.value.title === DEMO.downstreamTitle);
    if (!hasDownstream) {
      await createDownstream(registry, decisionId, actorId, now);
      repaired = true;
    }
    return { decisionId, created: false, repaired };
  }
  const seed = buildDemoSeed(now);
  const { decisionId } = await registry.createDecision(DEMO.projectKey, seed.decision, actorId, now);
  for (const ev of seed.evidence) {
    await registry.linkEvidence(DEMO.projectKey, decisionId, ev, actorId, now);
  }
  // Sanity: the record must be readable back through the same store.
  const check = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(DEMO.projectKey, decisionId));
  if (!check) throw new Error('seed verification failed: decision not readable after write');

  // Downstream decision depending on the first, so impact analysis and the
  // evidence graph show a real dependency path in the demo scenario.
  await createDownstream(registry, decisionId, actorId, now);
  const checkDownstream = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', DEMO.projectKey);
  if (!checkDownstream.some((r) => r.value.title === DEMO.downstreamTitle)) {
    throw new Error('seed verification failed: downstream decision not readable after write');
  }
  return { decisionId, created: true, repaired: false };
}

async function createDownstream(
  registry: RegistryService,
  sourceDecisionId: string,
  actorId: string,
  now: string,
): Promise<void> {
  const downstream = {
    ...buildDemoSeed(now).downstream,
    dependencies: [
      { type: 'decision' as const, refId: sourceDecisionId, importance: 'critical' as const, note: 'SYNTHETIC: phase 2 builds on the approved PAY rollout' },
    ],
  };
  await registry.createDecision(DEMO.projectKey, downstream, actorId, now);
}
