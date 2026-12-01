import type { DriftConfig } from '../domain/types';

/**
 * Default fallback reviewer: the installing user.
 *
 * Precedence (pure, unit-tested):
 * 1. An explicitly configured config.fallbackReviewerIds list always wins.
 * 2. Otherwise the captured installer's accountId becomes the sole fallback
 *    reviewer, so a project with no managers still has exactly one reachable
 *    reviewer from first run.
 * 3. If neither exists the list is empty and routing refuses with a clear
 *    error (see src/approval/authz.ts).
 *
 * The installer accountId is captured at first run (see
 * src/forge/installer.ts); Forge has no admin-listing path within this app's
 * scopes, and this avoids one entirely.
 */
export function effectiveFallbackReviewerIds(
  config: Pick<DriftConfig, 'fallbackReviewerIds'>,
  installerAccountId: string | null,
): string[] {
  if (config.fallbackReviewerIds.length > 0) return config.fallbackReviewerIds;
  return installerAccountId ? [installerAccountId] : [];
}
