import type { ApprovalRoute, DriftConfig } from '../domain/types';

/**
 * Server-side manager authorization.
 *
 * The per-project manager list (config.managersByProject) is the authority.
 * Fallback: projects with NO configured managers route to
 * config.fallbackReviewerIds, an explicitly configured global list. The app
 * deliberately does NOT enumerate site admins: that lookup requires the
 * manage:jira-configuration scope, which this app does not request. When a
 * project has managers, even a configured fallback reviewer who is not
 * listed cannot approve, dismiss, or update.
 *
 * This module is pure: every decision here is unit-testable without a site.
 */

export interface Routing {
  route: ApprovalRoute;
  /** accountIds the approval request is routed to. May be empty if neither
   * managers nor fallback reviewers are configured; the caller must surface
   * that. */
  recipientIds: string[];
  reason: string;
}

export function managersForProject(config: DriftConfig, projectKey: string): string[] {
  return config.managersByProject[projectKey] ?? [];
}

export function routeForProject(config: DriftConfig, projectKey: string): Routing {
  const managers = managersForProject(config, projectKey);
  if (managers.length > 0) {
    return {
      route: 'manager',
      recipientIds: managers,
      reason: `project ${projectKey} has ${managers.length} configured manager(s)`,
    };
  }
  const fallback = config.fallbackReviewerIds;
  return {
    route: 'fallback',
    recipientIds: fallback,
    reason:
      fallback.length > 0
        ? `project ${projectKey} has no configured managers; routed to ${fallback.length} configured fallback reviewer(s)`
        : `project ${projectKey} has no configured managers and no fallback reviewers are configured`,
  };
}

export function isAuthorizedReviewer(
  config: DriftConfig,
  projectKey: string,
  actorId: string,
): boolean {
  const managers = managersForProject(config, projectKey);
  if (managers.length > 0) {
    return managers.includes(actorId);
  }
  return config.fallbackReviewerIds.includes(actorId);
}
