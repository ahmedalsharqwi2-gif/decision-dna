import api, { route } from '@forge/api';
import type { DemoProject, DemoTargetDeps } from '../demo/targets';

/** Jira reads performed as the calling user, so results follow their permissions. */
export const jiraDemoDeps: DemoTargetDeps = {
  async listProjects(): Promise<DemoProject[]> {
    const res = await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=100&orderBy=key`, {
      headers: { Accept: 'application/json' },
    });
    if (res.status !== 200) throw new Error(`Could not list projects (status ${res.status})`);
    const body = (await res.json()) as { values?: Array<{ key?: string; name?: string }> };
    return (body.values ?? []).filter((p) => p.key).map((p) => ({ key: p.key!, name: p.name ?? p.key! }));
  },
  async listIssueKeys(projectKey: string, limit: number): Promise<string[]> {
    const jql = `project = "${projectKey}" ORDER BY created ASC`;
    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=${limit}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.status !== 200) throw new Error(`Could not read work items (status ${res.status})`);
    const body = (await res.json()) as { issues?: Array<{ key?: string }> };
    return (body.issues ?? []).map((i) => i.key ?? '').filter(Boolean);
  },
};
