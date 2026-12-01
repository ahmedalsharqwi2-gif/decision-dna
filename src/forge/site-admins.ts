import { asApp, route } from '@forge/api';
import { withBackoff } from './retry';

/**
 * Resolves the site's admin accountIds for the approval fallback route.
 * Integration-pending: runs only on a real site (needs read:jira-user,
 * already in the manifest scopes).
 *
 * Uses the standard `site-admins` group membership endpoint.
 */
export async function fetchSiteAdminAccountIds(): Promise<string[]> {
  const response = await withBackoff(() =>
    asApp().requestJira(route`/rest/api/3/group/member?groupname=site-admins&maxResults=200`),
  );
  if (!response.ok) {
    throw new Error(`site-admins lookup failed with status ${response.status}`);
  }
  const body = (await response.json()) as { values?: { accountId?: string }[] };
  return (body.values ?? [])
    .map((u) => u.accountId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
}
