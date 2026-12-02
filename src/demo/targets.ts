import type { DemoTarget } from './seed';

/**
 * Demo target discovery. The demo is no longer tied to a fixed project key:
 * the viewing user picks from the projects Jira says they can browse, and the
 * demo links up to three of that project's EXISTING issues. Nothing in Jira
 * or Confluence is created or modified. Requests are injectable so this is
 * unit-testable without the Forge runtime.
 */
export interface DemoProject { key: string; name: string }

export interface DemoTargetDeps {
  /** Projects the calling user can browse (Jira, as the user). */
  listProjects: () => Promise<DemoProject[]>;
  /** Up to `limit` issue keys of a project, oldest first (Jira, as the user). */
  listIssueKeys: (projectKey: string, limit: number) => Promise<string[]>;
}

const KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;
export const MAX_DEMO_ISSUES = 3;

export function isValidProjectKey(key: unknown): key is string {
  return typeof key === 'string' && KEY_RE.test(key);
}

export async function listDemoProjects(deps: DemoTargetDeps): Promise<DemoProject[]> {
  const projects = await deps.listProjects();
  return projects.filter((p) => isValidProjectKey(p.key)).sort((a, b) => a.key.localeCompare(b.key));
}

/** Validates the user's chosen project against what they can browse, then picks existing issues. */
export async function resolveDemoTarget(projectKey: unknown, deps: DemoTargetDeps): Promise<DemoTarget> {
  if (!isValidProjectKey(projectKey)) throw new Error('Choose a project to create the demo data in.');
  const allowed = await listDemoProjects(deps);
  if (!allowed.some((p) => p.key === projectKey)) {
    throw new Error(`Access denied: you cannot browse project ${projectKey}`);
  }
  const keys = (await deps.listIssueKeys(projectKey, MAX_DEMO_ISSUES)).filter((k) => k.startsWith(`${projectKey}-`)).slice(0, MAX_DEMO_ISSUES);
  if (keys.length === 0) {
    throw new Error(`Project ${projectKey} has no work items yet. Create at least one work item there, then load the demo data again.`);
  }
  return { projectKey, issueKeys: keys };
}
