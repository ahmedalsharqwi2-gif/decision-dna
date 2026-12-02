import api, { route } from '@forge/api';
import {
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

async function finish(result: ActionResult) {
  const baseUrl = await siteBaseUrl();
  return { ...result, citations: withUrls(result.citations, baseUrl) };
}

export const decisionDetails = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  return finish(await getDecisionDetails(store, projectKey, decisionId));
};

export const driftSignals = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  if (!projectKey) return { ok: false, error: 'projectKey is required', citations: [], data: {} };
  return finish(await getDriftSignals(store, projectKey, str(inputs, 'decisionId')));
};

export const riskBreakdown = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  return finish(await getRiskBreakdown(store, projectKey, decisionId));
};

export const decisionTimeline = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  return finish(await getDecisionTimeline(store, projectKey, decisionId));
};

export const impactedDecisions = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  return finish(await getImpactedDecisions(store, projectKey, decisionId));
};

export const decisionsForReview = async (request: unknown) => {
  const inputs = inputsOf(request);
  return finish(await getDecisionsForReview(store, str(inputs, 'projectKey')));
};

export const ownerQuestions = async (request: unknown) => {
  const inputs = inputsOf(request);
  const projectKey = str(inputs, 'projectKey');
  const decisionId = str(inputs, 'decisionId');
  if (!projectKey || !decisionId) return { ok: false, error: 'projectKey and decisionId are required', citations: [], data: {} };
  return finish(await getOwnerQuestions(store, projectKey, decisionId));
};
