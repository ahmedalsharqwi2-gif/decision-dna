import type { ApprovalRoute, DriftConfig } from '../domain/types';

/**
 * Server-side manager authorization.
 *
 * The per-project manager list (config.managersByProject) is the authority.
 * Site admins are a FALLBACK ONLY: they can act on a project when that
 * project has no managers configured at all. When a project has managers,
 * even a site admin who is not listed cannot approve, dismiss, or update.
 *
 * This module is pure: the caller supplies the site-admin accountIds it
 * resolved from Jira (see src/forge/site-admins.ts), so every decision here
 * is unit-testable without a site.
 */

export interface Routing {
  route: ApprovalRoute;
  /** accountIds the approval request is routed to. May be empty if neither
   * managers nor site admins are known; the caller must surface that. */
  recipientIds: string[];
  reason: string;
}

export function managersForProject(config: DriftConfig, projectKey: string): string[] {
  return config.managersByProject[projectKey] ?? [];
}

export function routeForProject(
  config: DriftConfig,
  projectKey: string,
  siteAdminIds: string[],
): Routing {
  const managers = managersForProject(config, projectKey);
  if (managers.length > 0) {
    return {
      route: 'manager',
      recipientIds: managers,
      reason: `project ${projectKey} has ${managers.length} configured manager(s)`,
    };
  }
  return {
    route: 'site-admin',
    recipientIds: siteAdminIds,
    reason: `project ${projectKey} has no configured managers; falling back to site admins`,
  };
}

export function isAuthorizedReviewer(
  config: DriftConfig,
  projectKey: string,
  actorId: string,
  siteAdminIds: string[],
): boolean {
  const managers = managersForProject(config, projectKey);
  if (managers.length > 0) {
    return managers.includes(actorId);
  }
  return siteAdminIds.includes(actorId);
}
