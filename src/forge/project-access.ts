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

export function makeProjectAccessChecker(requestFn: ProjectRequestFn = jiraProjectRequest) {
  async function canBrowseProject(projectKey: string): Promise<boolean> {
    try {
      const res = await requestFn(projectKey);
      return res.status === 200;
    } catch {
      // Fail closed: an unreachable Jira means no data is disclosed.
      return false;
    }
  }

  async function assertProjectAccess(projectKey: string): Promise<void> {
    if (!(await canBrowseProject(projectKey))) {
      throw new Error(`Access denied: you cannot browse project ${projectKey}`);
    }
  }

  async function filterAccessibleProjects(projectKeys: string[]): Promise<string[]> {
    const checks = await Promise.all(projectKeys.map(async (k) => ((await canBrowseProject(k)) ? k : null)));
    return checks.filter((k): k is string => k !== null);
  }

  return { canBrowseProject, assertProjectAccess, filterAccessibleProjects };
}

export const projectAccess = makeProjectAccessChecker();
