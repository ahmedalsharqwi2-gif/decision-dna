import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAuthorizedReviewer, routeForProject } from '../src/approval/authz';
import { DEFAULT_CONFIG } from '../src/domain/config';
import type { DriftConfig } from '../src/domain/types';

const MANAGER_A = 'acct-manager-a';
const MANAGER_B = 'acct-manager-b';
const FALLBACK = 'acct-fallback';
const STRANGER = 'acct-stranger';

const configWithManagers: DriftConfig = {
  ...DEFAULT_CONFIG,
  watchedProjects: ['SEC'],
  managersByProject: { SEC: [MANAGER_A, MANAGER_B] },
  fallbackReviewerIds: [FALLBACK],
};

const configNoManagers: DriftConfig = {
  ...DEFAULT_CONFIG,
  watchedProjects: ['OPS'],
  managersByProject: {},
  fallbackReviewerIds: [FALLBACK],
};

const configNoRoute: DriftConfig = {
  ...DEFAULT_CONFIG,
  watchedProjects: ['OPS'],
  managersByProject: {},
  fallbackReviewerIds: [],
};

describe('approval routing', () => {
  it('routes to the per-project manager list when configured', () => {
    const r = routeForProject(configWithManagers, 'SEC');
    assert.equal(r.route, 'manager');
    assert.deepEqual(r.recipientIds, [MANAGER_A, MANAGER_B]);
  });

  it('falls back to configured fallback reviewers only when the project has no managers', () => {
    const r = routeForProject(configNoManagers, 'OPS');
    assert.equal(r.route, 'fallback');
    assert.deepEqual(r.recipientIds, [FALLBACK]);
  });

  it('returns an empty recipient list when neither managers nor fallback reviewers exist', () => {
    const r = routeForProject(configNoRoute, 'OPS');
    assert.equal(r.route, 'fallback');
    assert.deepEqual(r.recipientIds, []);
  });
});

describe('reviewer authorization', () => {
  it('authorizes a listed manager', () => {
    assert.equal(isAuthorizedReviewer(configWithManagers, 'SEC', MANAGER_A), true);
  });

  it('denies a stranger', () => {
    assert.equal(isAuthorizedReviewer(configWithManagers, 'SEC', STRANGER), false);
  });

  it('denies a fallback reviewer when the project HAS managers (fallback is not an override)', () => {
    assert.equal(isAuthorizedReviewer(configWithManagers, 'SEC', FALLBACK), false);
  });

  it('authorizes a fallback reviewer when the project has NO managers', () => {
    assert.equal(isAuthorizedReviewer(configNoManagers, 'OPS', FALLBACK), true);
  });

  it('denies everyone when neither managers nor fallback reviewers exist', () => {
    assert.equal(isAuthorizedReviewer(configNoRoute, 'OPS', STRANGER), false);
  });
});
