import type { ProjectCheck } from './project-access';

/**
 * On-screen diagnostics for the global overview page.
 *
 * Shown in the empty and access-error states so the cause of an empty page is
 * explainable without forge-log access. The page is tenant-wide but the
 * project checks are per user, so this carries counts only: never a project
 * key, and never a count that names which projects exist. The per-key detail
 * stays in the app log.
 */
export interface OverviewDiagnostics {
  projectsChecked: number;
  accessibleProjects: number;
  returnedDecisions: number;
  deniedProjects: number;
  erroredProjects: number;
}

export function buildOverviewDiagnostics(
  checks: ProjectCheck[],
  counts: { stored: number; returned: number },
): OverviewDiagnostics {
  return {
    projectsChecked: checks.length,
    accessibleProjects: checks.filter((c) => c.outcome === 'allowed').length,
    returnedDecisions: counts.returned,
    deniedProjects: checks.filter((c) => c.outcome === 'denied').length,
    erroredProjects: checks.filter((c) => c.outcome === 'error').length,
  };
}
