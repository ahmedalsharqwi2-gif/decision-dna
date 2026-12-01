import type { DriftConfig } from './types';

export const DEFAULT_CONFIG: DriftConfig = {
  watchedProjects: [],
  doneStatuses: ['Done', 'Closed', 'Resolved'],
  blockedStatuses: ['Blocked'],
  managersByProject: {},
  fallbackReviewerIds: [],
  staleDays: 30,
  contradictionPatterns: [
    'reconsider',
    "won't make it",
    'will not make it',
    'blocked',
    'regression',
    'delay',
    'at risk',
  ],
};
