import { isAuthorizedReviewer } from '../approval/authz';
import type { DecisionRecord, DriftConfig } from '../domain/types';

/**
 * Server-side authorization for the decision registry (section 3/11).
 *
 * Forge app storage is NOT individual user authorization: every resolver
 * that mutates a decision must check the caller here first.
 *
 * Roles that may modify a decision:
 * - the decision owner;
 * - any listed approver;
 * - an authorized reviewer for the project (per-project manager, or a
 *   configured fallback reviewer when the project has no managers).
 *
 * Any authenticated account (a resolver context always carries one) may
 * create a decision in a project it can see; product-level project access
 * is enforced by Jira/Confluence themselves before the resolver runs.
 */

export class RegistryAuthorizationError extends Error {}

export function canModifyDecision(
  config: DriftConfig,
  projectKey: string,
  decision: DecisionRecord,
  actorId: string,
): boolean {
  if (!actorId) return false;
  if (decision.ownerId === actorId) return true;
  if ((decision.approverIds ?? []).includes(actorId)) return true;
  return isAuthorizedReviewer(config, projectKey, actorId);
}

export function assertCanModifyDecision(
  config: DriftConfig,
  projectKey: string,
  decision: DecisionRecord,
  actorId: string,
): void {
  if (!canModifyDecision(config, projectKey, decision, actorId)) {
    throw new RegistryAuthorizationError(
      `Account ${actorId} is not authorized to modify decision in project ${projectKey}`,
    );
  }
}
