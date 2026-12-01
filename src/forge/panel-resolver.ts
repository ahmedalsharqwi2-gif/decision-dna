import Resolver from '@forge/resolver';
import { ApprovalService, type ActorContext } from '../approval/service';
import { createReviewIssueAsApp } from '../approval/issue-creator';
import type { Assumption } from '../domain/types';
import { resolveIssuePanel } from '../panels/resolver';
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
  return resolveIssuePanel(store, loadDriftConfig, { issueKey, projectKey, actorId });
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
