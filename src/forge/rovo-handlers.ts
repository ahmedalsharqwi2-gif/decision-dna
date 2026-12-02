import api, { route } from '@forge/api';
import {
  AmbiguousDecisionRef,
  getDecisionDetails,
  getDecisionTimeline,
  getDecisionsForReview,
  getDriftSignals,
  getImpactedDecisions,
  getOwnerQuestions,
  getRiskBreakdown,
  type ActionResult,
  type Citation,
} from '../rovo/actions';
import { KvsEntityStore } from './storage-adapter';
import { projectAccess } from './project-access';

/**
 * Forge-facing wrappers for the DecisionDNA Analyst's read-only actions.
 * Each handler parses its declared inputs, runs the unit-tested pure action
 * over app storage, and decorates citations with URLs for the installed site.
 *
 * No handler in this file writes anything. There is deliberately no action
 * for approving, dismissing, creating or editing: the agent cannot be talked
 * into a mutation that has no code path.
 */

const store = new KvsEntityStore();

let cachedBaseUrl: string | null = null;

/** Site base URL from Jira's serverInfo (read:jira-work), cached per invocation container. */
async function siteBaseUrl(): Promise<string | null> {
  if (cachedBaseUrl) return cachedBaseUrl;
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { baseUrl?: string };
    cachedBaseUrl = body.baseUrl ?? null;
    return cachedBaseUrl;
  } catch {
    return null;
  }
}

function withUrls(citations: Citation[], baseUrl: string | null) {
  return citations.map((c) => {
    let url: string | null = null;
    if (baseUrl && c.type === 'jira-issue') url = `${baseUrl}/browse/${c.id}`;
    if (baseUrl && c.type === 'confluence-page') url = `${baseUrl}/wiki/pages/viewinfo.action?pageId=${encodeURIComponent(c.id)}`;
    return { ...c, url };
  });
}

type Inputs = Record<string, unknown>;

function inputsOf(request: unknown): Inputs {
  // Action functions receive their declared inputs as the first argument;
  // accept both the plain object and a { payload } envelope defensively.
  const r = request as { payload?: Inputs };
  return (r?.payload ?? (request as Inputs) ?? {}) as Inputs;
}

function str(inputs: Inputs, key: string): string | undefined {
  const v = inputs[key];
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
}

/** Section 11: Rovo answers only cover projects the asking user can browse. */
async function gate(projectKey: string): Promise<{ ok: false; error: string; citations: []; data: Record<string, never> } | null> {
  if (await projectAccess.canBrowseProject(projectKey)) return null;
  return { ok: false, error: `Access denied: you cannot browse project ${projectKey}`, citations: [], data: {} };
}

async function finish(result: ActionResult) {
  const baseUrl = await siteBaseUrl();
  return { ...result, citations: withUrls(result.citations, baseUrl) };
}

async function finishSafe(action: string, run: () => Promise<ActionResult>) {
  try {
    const result = await run();
    const why = result.ok ? '' : ` error="${String((result as { error?: string }).error ?? '').slice(0, 160)}"`;
    console.log(`decision-dna rovo: action=${action} ok=${result.ok} citations=${result.citations.length}${why}`);
    return await finish(result);
  } catch (e) {
    if (e instanceof AmbiguousDecisionRef) console.log(`decision-dna rovo: action=${action} ok=false citations=0 error="ambiguous reference"`);
    if (e instanceof AmbiguousDecisionRef) return { ok: false, error: e.message, citations: [], data: { candidates: e.candidates } };
    throw e;
  }
}

export const decisionDetails = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  const denied = await gate(projectKey); if (denied) return denied;
  return finishSafe('dd-decision-details', () => getDecisionDetails(store, projectKey, decisionId));
};

export const driftSignals = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  if (!projectKey) return { ok: false, error: 'projectKey is required', citations: [], data: {} };
  const denied = await gate(projectKey); if (denied) return denied;
  return finishSafe('dd-drift-signals', () => getDriftSignals(store, projectKey, str(inputs, 'decisionId')));
};

export const riskBreakdown = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  const denied = await gate(projectKey); if (denied) return denied;
  return finishSafe('dd-risk-breakdown', () => getRiskBreakdown(store, projectKey, decisionId));
};

export const decisionTimeline = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  const denied = await gate(projectKey); if (denied) return denied;
  return finishSafe('dd-decision-timeline', () => getDecisionTimeline(store, projectKey, decisionId));
};

export const impactedDecisions = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  const denied = await gate(projectKey); if (denied) return denied;
  return finishSafe('dd-impacted-decisions', () => getImpactedDecisions(store, projectKey, decisionId));
};

export const decisionsForReview = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  if (projectKey) {
    const denied = await gate(projectKey);
    if (denied) return denied;
    return finishSafe('dd-decisions-for-review', () => getDecisionsForReview(store, projectKey));
  }
  const result = await getDecisionsForReview(store, undefined);
  const items = (result.data as { decisionsRequiringReview?: { projectKey?: string }[] }).decisionsRequiringReview ?? [];
  const keys = [...new Set(items.map((i) => i.projectKey).filter((k): k is string => typeof k === 'string'))];
  const accessible = new Set(await projectAccess.filterAccessibleProjects(keys));
  const filtered = items.filter((i) => i.projectKey && accessible.has(i.projectKey));
  return finish({ ...result, data: { ...(result.data as object), decisionsRequiringReview: filtered } });
};

export const ownerQuestions = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  const denied = await gate(projectKey); if (denied) return denied;
  return finishSafe('dd-owner-questions', () => getOwnerQuestions(store, projectKey, decisionId));
};
