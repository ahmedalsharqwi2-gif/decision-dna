import api, { route } from '@forge/api';

/**
 * Project access gate (directive section 11: cross-project disclosure).
 *
 * Stored decision/evidence data is only returned to a user who can actually
 * browse the owning Jira project - Forge app storage is tenant-wide and is
 * NOT a substitute for per-user authorization. The check asks Jira as the
 * calling user: GET /rest/api/3/project/{key} succeeds only when the user
 * has Browse Projects on that project, and 403/404 both mean "no".
 *
 * The request function is injectable so the gate is unit-testable without
 * Forge runtime mocks.
 */
export type ProjectRequestFn = (projectKey: string) => Promise<{ status: number }>;

const jiraProjectRequest: ProjectRequestFn = async (projectKey) => {
  const res = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`, {
    headers: { Accept: 'application/json' },
  });
  return { status: res.status };
};

export interface ProjectCheck { key: string; outcome: 'allowed' | 'denied' | 'error' }

export function makeProjectAccessChecker(requestFn: ProjectRequestFn = jiraProjectRequest, log: (msg: string) => void = console.log) {
  async function checkProject(projectKey: string): Promise<ProjectCheck> {
    try {
      const res = await requestFn(projectKey);
      if (res.status === 200) return { key: projectKey, outcome: 'allowed' };
      log(`decision-dna access-check: project ${projectKey} denied (status ${res.status})`);
      return { key: projectKey, outcome: 'denied' };
    } catch (err) {
      // Fail closed: an unreachable Jira means no data is disclosed.
      log(`decision-dna access-check: project ${projectKey} check errored: ${err instanceof Error ? err.message : String(err)}`);
      return { key: projectKey, outcome: 'error' };
    }
  }

  async function canBrowseProject(projectKey: string): Promise<boolean> {
    return (await checkProject(projectKey)).outcome === 'allowed';
  }

  async function assertProjectAccess(projectKey: string): Promise<void> {
    if (!(await canBrowseProject(projectKey))) {
      throw new Error(`Access denied: you cannot browse project ${projectKey}`);
    }
  }

  async function filterAccessibleProjects(projectKeys: string[]): Promise<string[]> {
    const checks = await checkProjects(projectKeys);
    return checks.filter((c) => c.outcome === 'allowed').map((c) => c.key);
  }

  async function checkProjects(projectKeys: string[]): Promise<ProjectCheck[]> {
    return Promise.all(projectKeys.map((k) => checkProject(k)));
  }

  return { canBrowseProject, assertProjectAccess, filterAccessibleProjects, checkProjects };
}

export const projectAccess = makeProjectAccessChecker();
