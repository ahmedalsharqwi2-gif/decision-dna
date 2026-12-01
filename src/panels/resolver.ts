import type { ConfigProvider } from '../approval/service';
import { isAuthorizedReviewer, routeForProject } from '../approval/authz';
import { decisionKey, reviewKey } from '../domain/keys';
import {
  ENTITY,
  type DecisionRecord,
  type DriftSignalRecord,
  type EvidenceRecord,
  type ReviewRecord,
} from '../domain/types';
import type { EntityStore } from '../storage/entity-store';
import { buildIssuePanelModel, type PanelDecisionInput, type PanelModel } from './model';

/**
 * Data-side resolver for the Jira issue panel. Fully unit-testable: it only
 * talks to the EntityStore abstraction. The Forge-facing wrapper is
 * src/forge/panel-resolver.ts (integration-pending).
 *
 * Lookup path: evidence records whose refId is the viewed issue key lead to
 * their decisions; each decision's signals come from the by-decision
 * partition; each signal's review comes from the review entity.
 */
export async function resolveIssuePanel(
  store: EntityStore,
  getConfig: ConfigProvider,
  input: {
    issueKey: string;
    projectKey: string;
    /** accountId of the user viewing the panel. */
    actorId: string;
    siteAdminIds: string[];
  },
): Promise<PanelModel> {
  const config = await getConfig();
  const evidenceRows = await store.queryByAttribute<EvidenceRecord>(ENTITY.evidence, 'refId', input.issueKey);

  const decisionIds = [...new Set(evidenceRows.map((r) => r.value.decisionId))];
  const decisions: PanelDecisionInput[] = [];
  for (const decisionId of decisionIds) {
    const projectKey = evidenceRows.find((r) => r.value.decisionId === decisionId)!.value.projectKey;
    const decision = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
    if (!decision) continue;
    const signalRows = await store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', decisionId);
    const signals = await Promise.all(
      signalRows.map(async (row) => {
        // Signal keys are `signal#<decisionId>#<fingerprint>`; the
        // fingerprint doubles as the signalId the review entity is keyed by.
        const signalId = row.key.split('#')[2]!;
        const review = await store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
        return { signalId, signal: row.value, reviewState: review?.state ?? ('none' as const) };
      }),
    );
    decisions.push({ decisionId, decision, signals });
  }

  const actorCanAct = isAuthorizedReviewer(config, input.projectKey, input.actorId, input.siteAdminIds);
  const routedTo = decisions.length > 0
    ? routeForProject(config, input.projectKey, input.siteAdminIds).route
    : null;

  return buildIssuePanelModel({
    issueKey: input.issueKey,
    projectKey: input.projectKey,
    decisions,
    actorCanAct,
    routedTo,
  });
}
