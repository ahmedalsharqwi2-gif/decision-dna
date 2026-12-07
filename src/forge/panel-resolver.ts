import Resolver from '@forge/resolver';
import { ApprovalService, type ActorContext } from '../approval/service';
import { createReviewIssueAsApp, findReviewIssueAsApp } from '../approval/issue-creator';
import type { Assumption } from '../domain/types';
import { parseRegisterInput } from '../capture/register-input';
import { seedDemo } from '../demo/seed';
import { listDemoProjects, resolveDemoTarget } from '../demo/targets';
import { jiraDemoDeps } from './demo-deps';
import { listProjectDecisions } from '../panels/project-view';
import { resolveIssuePanel } from '../panels/resolver';
import { RegistryService } from '../registry/service';
import { loadDriftConfig } from './config-loader';
import { KvsEntityStore } from './storage-adapter';

/**
 * Forge-facing resolver behind the jira:issuePanel module.
 * Integration-pending glue: every code path it calls is unit-tested against
 * the EntityStore abstraction; this file only wires real context (accountId,
 * issueKey, projectKey) and real site lookups (site admins, issue creation)
 * to those services.
 */

interface ResolverContext {
  accountId?: string;
  platformContext?: { issueKey?: string; projectKey?: string };
  extension?: { issue?: { key?: string }; project?: { key?: string } };
}

const store = new KvsEntityStore();
const approval = new ApprovalService(store, loadDriftConfig);

function requireContext(context: ResolverContext): { actorId: string; issueKey: string; projectKey: string } {
  const actorId = context.accountId;
  const issueKey = context.platformContext?.issueKey ?? context.extension?.issue?.key;
  const projectKey = context.platformContext?.projectKey ?? context.extension?.project?.key;
  if (!actorId || !issueKey || !projectKey) {
    throw new Error('Missing resolver context (accountId, issueKey or projectKey)');
  }
  return { actorId, issueKey, projectKey };
}

async function actorCtx(context: ResolverContext): Promise<ActorContext & { actorId: string }> {
  const { actorId } = requireContext(context);
  return { actorId, now: new Date().toISOString() };
}

const resolver = new Resolver();

resolver.define('getPanelData', async ({ context }: { context: ResolverContext }) => {
  const { actorId, issueKey, projectKey } = requireContext(context);
  console.log(`decision-dna panel: getPanelData issue=${issueKey} project=${projectKey}`);
  try {
    const model = await resolveIssuePanel(store, loadDriftConfig, { issueKey, projectKey, actorId });
    const projectDecisions = await listProjectDecisions(store, projectKey);
    console.log(`decision-dna panel: rendered issue=${issueKey} linked=${model.sections.length} projectDecisions=${projectDecisions.length}`);
    return { ...model, projectDecisions };
  } catch (err) {
    console.log(`decision-dna panel: getPanelData FAILED issue=${issueKey} project=${projectKey}: ${err instanceof Error ? err.message : String(err)}`);
    throw err;
  }
});

// Capture path: register the viewed issue as a decision (audited via RegistryService).
resolver.define('registerDecision', async ({ payload, context }: { payload: { title?: unknown; assumptions?: unknown; reviewDeadline?: unknown }; context: ResolverContext }) => {
  const { actorId, issueKey, projectKey } = requireContext(context);
  const input = parseRegisterInput(payload);
  const registry = new RegistryService(store);
  const now = new Date().toISOString();
  const { decisionId } = await registry.createDecision(projectKey, {
    title: input.title,
    description: `Registered from the issue panel on ${issueKey}.`,
    status: 'approved',
    ownerId: actorId,
    projectKey,
    conditions: [],
    assumptions: input.assumptions,
    dependencies: [],
    expectedOutcomes: [],
    ...(input.reviewDeadline ? { reviewDeadline: input.reviewDeadline } : {}),
  }, actorId, now);
  await registry.linkEvidence(projectKey, decisionId, {
    type: 'jira-issue',
    refId: issueKey,
    relation: 'supports',
    criticality: 'high',
    capturedAt: now,
    projectKey,
  }, actorId, now);
  return { decisionId };
});

// Demo data: the user picks a project they can browse; the demo links up to
// three of its existing issues. App storage only, no Jira/Confluence writes.
resolver.define('listDemoProjects', async ({ context }: { context: ResolverContext }) => {
  requireContext(context);
  return { projects: await listDemoProjects(jiraDemoDeps) };
});

resolver.define('seedDemo', async ({ payload, context }: { payload?: { projectKey?: unknown }; context: ResolverContext }) => {
  const { actorId } = requireContext(context);
  const target = await resolveDemoTarget(payload?.projectKey, jiraDemoDeps);
  return { ...(await seedDemo(store, actorId, new Date().toISOString(), target)), projectKey: target.projectKey, issueKeys: target.issueKeys };
});

resolver.define('requestApproval', async ({ payload, context }: { payload: { decisionId: string; signalId: string }; context: ResolverContext }) => {
  const { projectKey } = requireContext(context);
  const ctx = await actorCtx(context);
  return approval.requestApproval(projectKey, payload.decisionId, payload.signalId, ctx);
});

resolver.define('confirm', async ({ payload, context }: { payload: { decisionId: string; signalId: string }; context: ResolverContext }) => {
  const { projectKey } = requireContext(context);
  const ctx = await actorCtx(context);
  return approval.confirm(projectKey, payload.decisionId, payload.signalId, ctx, createReviewIssueAsApp, findReviewIssueAsApp);
});

resolver.define('dismiss', async ({ payload, context }: { payload: { decisionId: string; signalId: string; reason: string }; context: ResolverContext }) => {
  const { projectKey } = requireContext(context);
  const ctx = await actorCtx(context);
  return approval.dismiss(projectKey, payload.decisionId, payload.signalId, payload.reason, ctx);
});

resolver.define('updateAssumptions', async ({ payload, context }: { payload: { decisionId: string; signalId: string; assumptions: Assumption[] }; context: ResolverContext }) => {
  const { projectKey } = requireContext(context);
  const ctx = await actorCtx(context);
  return approval.resolveByAssumptionUpdate(projectKey, payload.decisionId, payload.signalId, payload.assumptions, ctx);
});

resolver.define('finalReview', async ({ payload, context }: { payload: { decisionId: string; signalId: string; verdict: 'uphold' | 'amend' | 'supersede'; reason: string }; context: ResolverContext }) => {
  const { projectKey } = requireContext(context);
  const ctx = await actorCtx(context);
  return approval.finalReview(projectKey, payload.decisionId, payload.signalId, payload.verdict, payload.reason, ctx);
});

export const handler = resolver.getDefinitions();
