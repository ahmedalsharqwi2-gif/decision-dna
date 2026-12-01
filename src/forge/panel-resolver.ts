import Resolver from '@forge/resolver';
import { ApprovalService, type ActorContext } from '../approval/service';
import { createReviewIssueAsApp } from '../approval/issue-creator';
import type { Assumption } from '../domain/types';
import { parseRegisterInput } from '../capture/register-input';
import { seedDemo } from '../demo/seed';
import { listProjectDecisions } from '../panels/project-view';
import { resolveIssuePanel } from '../panels/resolver';
import { RegistryService } from '../registry/service';
import { loadDriftConfig } from './config-loader';
import { recordInstallerIfMissing } from './installer';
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
  // First-run installer capture: the first user-context invocation records
  // the invoking accountId, which becomes the default fallback reviewer.
  await recordInstallerIfMissing(actorId);
  return { actorId, now: new Date().toISOString() };
}

const resolver = new Resolver();

resolver.define('getPanelData', async ({ context }: { context: ResolverContext }) => {
  const { actorId, issueKey, projectKey } = requireContext(context);
  await recordInstallerIfMissing(actorId);
  const model = await resolveIssuePanel(store, loadDriftConfig, { issueKey, projectKey, actorId });
  const projectDecisions = await listProjectDecisions(store, projectKey);
  return { ...model, projectDecisions };
});

// Capture path: register the viewed issue as a decision (audited via RegistryService).
resolver.define('registerDecision', async ({ payload, context }: { payload: { title?: unknown; assumptions?: unknown; reviewDeadline?: unknown }; context: ResolverContext }) => {
  const { actorId, issueKey, projectKey } = requireContext(context);
  await recordInstallerIfMissing(actorId);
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

// Demo seed: loads the labelled synthetic demo decision for PAY / DEC page 65686.
resolver.define('seedDemo', async ({ context }: { context: ResolverContext }) => {
  const { actorId } = requireContext(context);
  await recordInstallerIfMissing(actorId);
  return seedDemo(store, actorId, new Date().toISOString());
});

resolver.define('requestApproval', async ({ payload, context }: { payload: { decisionId: string; signalId: string }; context: ResolverContext }) => {
  const { projectKey } = requireContext(context);
  const ctx = await actorCtx(context);
  return approval.requestApproval(projectKey, payload.decisionId, payload.signalId, ctx);
});

resolver.define('confirm', async ({ payload, context }: { payload: { decisionId: string; signalId: string }; context: ResolverContext }) => {
  const { projectKey } = requireContext(context);
  const ctx = await actorCtx(context);
  return approval.confirm(projectKey, payload.decisionId, payload.signalId, ctx, createReviewIssueAsApp);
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

export const handler = resolver.getDefinitions();
