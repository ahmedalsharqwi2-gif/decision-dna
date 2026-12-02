import Resolver from '@forge/resolver';
import { ENTITY, type DecisionRecord } from '../domain/types';
import { parseRegisterInput } from '../capture/register-input';
import { RegistryService } from '../registry/service';
import { riskBand } from '../risk/model';
import { loadDriftConfig } from './config-loader';
import { KvsEntityStore } from './storage-adapter';
import { projectAccess } from './project-access';

/**
 * Forge-facing resolver behind the Confluence macro (section 9).
 * The macro shows decision health for decisions sourced from the current
 * page and registers the page as a decision source. Registration writes to
 * app storage only - no Confluence write scope is requested or needed.
 */

interface MacroContext {
  accountId?: string;
  platformContext?: { contentId?: string; spaceKey?: string };
  extension?: { content?: { id?: string }; space?: { key?: string } };
}

const store = new KvsEntityStore();
const registry = new RegistryService(store, loadDriftConfig);
const resolver = new Resolver();

function pageContext(context: MacroContext): { actorId: string; pageId: string } {
  const actorId = context.accountId;
  const pageId = context.platformContext?.contentId ?? context.extension?.content?.id;
  if (!actorId || !pageId) throw new Error('Missing macro context (accountId or contentId)');
  return { actorId, pageId };
}

resolver.define('getMacroData', async ({ context }: { context: MacroContext }) => {
  const { actorId, pageId } = pageContext(context);
  const rows = await store.queryByAttribute<DecisionRecord>(ENTITY.decision, 'sourcePageId', pageId);
  // Cross-project disclosure gate: only decisions in projects the viewer can browse.
  const accessible = new Set(await projectAccess.filterAccessibleProjects([...new Set(rows.map((r) => r.value.projectKey))]));
  const visible = rows.filter((r) => accessible.has(r.value.projectKey));
  return {
    pageId,
    decisions: visible.map((r) => ({
      decisionId: r.key.split('#')[2]!,
      projectKey: r.value.projectKey,
      title: r.value.title,
      status: r.value.status,
      driftState: r.value.driftState,
      riskScore: r.value.riskScore,
      riskBand: riskBand(r.value.riskScore),
    })),
  };
});

/** Register a decision sourced from this Confluence page (audited; auth = authenticated user). */
resolver.define('registerDecisionFromPage', async ({ payload, context }: { payload: { projectKey?: unknown; title?: unknown; assumptions?: unknown; reviewDeadline?: unknown }; context: MacroContext }) => {
  const { actorId, pageId } = pageContext(context);
  const projectKey = typeof payload.projectKey === 'string' ? payload.projectKey.trim().toUpperCase() : '';
  if (!/^[A-Z][A-Z0-9]+$/.test(projectKey)) {
    throw new Error('A valid Jira project key (e.g. PAY) is required so the decision can be routed to project managers');
  }
  await projectAccess.assertProjectAccess(projectKey);
  const input = parseRegisterInput(payload);
  const now = new Date().toISOString();
  const { decisionId } = await registry.createDecision(projectKey, {
    title: input.title,
    description: `Registered from Confluence page ${pageId}.`,
    status: 'proposed',
    ownerId: actorId,
    projectKey,
    sourcePageId: pageId,
    conditions: [],
    assumptions: input.assumptions,
    dependencies: [],
    expectedOutcomes: [],
    ...(input.reviewDeadline ? { reviewDeadline: input.reviewDeadline } : {}),
  }, actorId, now);
  await registry.linkEvidence(projectKey, decisionId, {
    type: 'confluence-page',
    refId: pageId,
    relation: 'supports',
    criticality: 'high',
    capturedAt: now,
    projectKey,
  }, actorId, now);
  return { decisionId };
});

export const handler = resolver.getDefinitions();
