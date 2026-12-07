import api, { route } from '@forge/api';
import Resolver from '@forge/resolver';
import { ENTITY, type DecisionRecord, type DriftSignalRecord, type ReviewRecord } from '../domain/types';
import { decisionKey, reviewKey } from '../domain/keys';
import { buildDecisionGraph, buildProjectGraph } from '../registry/graph';
import { analyzeImpact } from '../registry/impact';
import { loadAllDecisions } from '../registry/impact';
import { buildTimeline } from '../registry/timeline';
import { RegistryService, type DecisionPatch } from '../registry/service';
import { riskBand } from '../risk/model';
import { listProjectDecisions } from '../panels/project-view';
import { loadDriftConfig } from './config-loader';
import { KvsEntityStore } from './storage-adapter';
import { projectAccess } from './project-access';
import { buildOverviewDiagnostics } from './overview-diagnostics';

/**
 * Forge-facing resolver behind the Jira project page, Jira global page and
 * Confluence global page (all served by the pages-ui static resource).
 * Read methods are available to any authenticated user of the product page;
 * the single mutation (updateDecision) enforces registry authz server-side
 * through RegistryService with the live drift config.
 */

interface PageContext {
  accountId?: string;
  platformContext?: { projectKey?: string; contentId?: string };
  extension?: { project?: { key?: string } };
}

const store = new KvsEntityStore();
const registry = new RegistryService(store, loadDriftConfig);

const resolver = new Resolver();

let cachedBaseUrl: string | null = null;

/** The SPA needs the site base URL to build source-record links. */
resolver.define('getSiteInfo', async ({ context }: { context: PageContext }) => {
  actorIdOf(context);
  if (!cachedBaseUrl) {
    try {
      const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`, { headers: { Accept: 'application/json' } });
      if (res.ok) cachedBaseUrl = ((await res.json()) as { baseUrl?: string }).baseUrl ?? null;
    } catch {
      cachedBaseUrl = null;
    }
  }
  return { baseUrl: cachedBaseUrl };
});

function actorIdOf(context: PageContext): string {
  if (!context.accountId) throw new Error('Missing resolver context (accountId)');
  return context.accountId;
}

function signalIdFromKey(key: string): string {
  return key.split('#')[2]!;
}

async function decisionSummary(projectKey: string, decisionId: string, record: DecisionRecord) {
  const signalRows = await store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', decisionId);
  const openSignals = signalRows.filter((r) => r.value.state === 'open' || r.value.state === 'under-review').length;
  return {
    decisionId,
    projectKey,
    title: record.title,
    status: record.status,
    driftState: record.driftState,
    riskScore: record.riskScore,
    riskBand: riskBand(record.riskScore),
    ownerId: record.ownerId,
    reviewDeadline: record.reviewDeadline ?? null,
    openSignals,
    totalSignals: signalRows.length,
  };
}

/** Global overview: registry, health, risk distribution, open signals, review queue. */
resolver.define('getGlobalOverview', async ({ context }: { context: PageContext }) => {
  actorIdOf(context);
  const all = await loadAllDecisions(store);
  console.log(`decision-dna pages: getGlobalOverview stored=${all.length} projects=${[...new Set(all.map((d) => d.projectKey))].join(',') || 'none'}`);
  const checks = await projectAccess.checkProjects([...new Set(all.map((d) => d.projectKey))]);
  const accessible = new Set(checks.filter((c) => c.outcome === 'allowed').map((c) => c.key));
  const decisions = all.filter((d) => accessible.has(d.projectKey));
  // Distinguish "no decisions" from "access verification failed": when the
  // store holds decisions but every project check errored (not denied),
  // the UI must not claim the registry is empty.
  const accessError = all.length > 0 && decisions.length === 0 && checks.some((c) => c.outcome === 'error');
  const summaries = [] as Awaited<ReturnType<typeof decisionSummary>>[];
  for (const d of decisions) summaries.push(await decisionSummary(d.projectKey, d.decisionId, d.record));

  const byDrift = { clear: 0, flagged: 0, violated: 0 };
  const byBand = { low: 0, moderate: 0, high: 0, critical: 0 };
  for (const s of summaries) {
    byDrift[s.driftState] += 1;
    byBand[s.riskBand] += 1;
  }

  // Review queue: reviews awaiting a manager, with their decision context.
  const reviewQueue: Record<string, unknown>[] = [];
  for (const d of decisions) {
    const signalRows = await store.queryByPartition<DriftSignalRecord>(ENTITY.driftSignal, 'by-decision', d.decisionId);
    for (const row of signalRows) {
      const signalId = signalIdFromKey(row.key);
      const review = await store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
      if (review?.state !== 'awaiting-manager') continue;
      reviewQueue.push({
        signalId,
        decisionId: d.decisionId,
        projectKey: d.projectKey,
        decisionTitle: d.record.title,
        ruleId: row.value.ruleId,
        severity: row.value.severity,
        kind: row.value.kind,
        summary: row.value.summary,
        requestedAt: review.createdAt,
        routedTo: review.routedTo ?? null,
      });
    }
  }

  const projects = [...new Set(decisions.map((d) => d.projectKey))];
  return {
    accessError,
    // On-screen diagnostics (shown in the empty/access-error state) so the
    // cause of an empty page is explainable without forge-log access.
    diagnostics: buildOverviewDiagnostics(checks, { stored: all.length, returned: summaries.length }),
    decisionCount: summaries.length,
    byDriftState: byDrift,
    byRiskBand: byBand,
    openSignals: summaries.reduce((acc, s) => acc + s.openSignals, 0),
    reviewQueue,
    decisions: summaries,
    projects,
  };
});

resolver.define('getProjectOverview', async ({ payload, context }: { payload: { projectKey: string }; context: PageContext }) => {
  actorIdOf(context);
  await projectAccess.assertProjectAccess(payload.projectKey);
  const rows = await listProjectDecisions(store, payload.projectKey);
  return { projectKey: payload.projectKey, decisions: rows };
});

resolver.define('getDecisionGraph', async ({ payload, context }: { payload: { projectKey: string; decisionId: string }; context: PageContext }) => {
  actorIdOf(context);
  await projectAccess.assertProjectAccess(payload.projectKey);
  return buildDecisionGraph(store, payload.projectKey, payload.decisionId);
});

resolver.define('getProjectGraph', async ({ payload, context }: { payload: { projectKey: string }; context: PageContext }) => {
  actorIdOf(context);
  await projectAccess.assertProjectAccess(payload.projectKey);
  return buildProjectGraph(store, payload.projectKey);
});

resolver.define('getImpact', async ({ payload, context }: { payload: { projectKey: string; decisionId: string }; context: PageContext }) => {
  actorIdOf(context);
  await projectAccess.assertProjectAccess(payload.projectKey);
  // Impact edges can cross projects; the walk stops at the caller's projects.
  const all = await loadAllDecisions(store);
  const accessible = new Set(await projectAccess.filterAccessibleProjects([...new Set(all.map((d) => d.projectKey))]));
  return analyzeImpact(store, payload.projectKey, payload.decisionId, accessible);
});

resolver.define('getTimeline', async ({ payload, context }: { payload: { projectKey: string; decisionId: string }; context: PageContext }) => {
  actorIdOf(context);
  await projectAccess.assertProjectAccess(payload.projectKey);
  return buildTimeline(store, payload.projectKey, payload.decisionId);
});

resolver.define('getDecisionDetail', async ({ payload, context }: { payload: { projectKey: string; decisionId: string }; context: PageContext }) => {
  actorIdOf(context);
  await projectAccess.assertProjectAccess(payload.projectKey);
  const decision = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(payload.projectKey, payload.decisionId));
  if (!decision) throw new Error(`Decision ${payload.decisionId} not found in ${payload.projectKey}`);
  const versions = await registry.getVersionHistory(payload.decisionId);
  return {
    decision,
    riskBand: riskBand(decision.riskScore),
    riskFactors: decision.riskFactors ?? [],
    versionCount: versions.length,
  };
});

/** Search/filter over the registry (global page search bar). */
resolver.define('searchDecisions', async ({ payload, context }: { payload: { query?: string; projectKey?: string; driftState?: string }; context: PageContext }) => {
  actorIdOf(context);
  let decisions = await loadAllDecisions(store);
  if (payload.projectKey) {
    await projectAccess.assertProjectAccess(payload.projectKey);
    decisions = decisions.filter((d) => d.projectKey === payload.projectKey);
  } else {
    const accessible = new Set(await projectAccess.filterAccessibleProjects([...new Set(decisions.map((d) => d.projectKey))]));
    decisions = decisions.filter((d) => accessible.has(d.projectKey));
  }
  if (payload.driftState) decisions = decisions.filter((d) => d.record.driftState === payload.driftState);
  const q = payload.query?.trim().toLowerCase();
  if (q) {
    decisions = decisions.filter(
      (d) => d.record.title.toLowerCase().includes(q) || d.record.description.toLowerCase().includes(q),
    );
  }
  const out = [] as Awaited<ReturnType<typeof decisionSummary>>[];
  for (const d of decisions) out.push(await decisionSummary(d.projectKey, d.decisionId, d.record));
  return { results: out };
});

/** The one mutation exposed to pages: per-field audited, authz-enforced update. */
resolver.define('updateDecision', async ({ payload, context }: { payload: { projectKey: string; decisionId: string; patch: DecisionPatch }; context: PageContext }) => {
  const actorId = actorIdOf(context);
  await projectAccess.assertProjectAccess(payload.projectKey);
  return registry.updateDecision(payload.projectKey, payload.decisionId, payload.patch, actorId, new Date().toISOString());
});

export const handler = resolver.getDefinitions();
