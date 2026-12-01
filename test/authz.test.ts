import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAuthorizedReviewer, routeForProject } from '../src/approval/authz';
import { DEFAULT_CONFIG } from '../src/domain/config';
import type { DriftConfig } from '../src/domain/types';

const MANAGER_A = 'acct-manager-a';
const MANAGER_B = 'acct-manager-b';
const ADMIN = 'acct-site-admin';
const STRANGER = 'acct-stranger';

const configWithManagers: DriftConfig = {
  ...DEFAULT_CONFIG,
  watchedProjects: ['SEC'],
  managersByProject: { SEC: [MANAGER_A, MANAGER_B] },
};

const configNoManagers: DriftConfig = {
  ...DEFAULT_CONFIG,
  watchedProjects: ['OPS'],
  managersByProject: {},
};

describe('approval routing', () => {
  it('routes to the per-project manager list when configured', () => {
    const r = routeForProject(configWithManagers, 'SEC', [ADMIN]);
    assert.equal(r.route, 'manager');
    assert.deepEqual(r.recipientIds, [MANAGER_A, MANAGER_B]);
  });

  it('falls back to site admins only when the project has no managers', () => {
    const r = routeForProject(configNoManagers, 'OPS', [ADMIN]);
    assert.equal(r.route, 'site-admin');
    assert.deepEqual(r.recipientIds, [ADMIN]);
  });

  it('returns an empty recipient list when neither managers nor admins exist', () => {
    const r = routeForProject(configNoManagers, 'OPS', []);
    assert.equal(r.route, 'site-admin');
    assert.deepEqual(r.recipientIds, []);
  });
});

describe('reviewer authorization', () => {
  it('authorizes a listed manager', () => {
    assert.equal(isAuthorizedReviewer(configWithManagers, 'SEC', MANAGER_A, [ADMIN]), true);
  });

  it('denies a stranger', () => {
    assert.equal(isAuthorizedReviewer(configWithManagers, 'SEC', STRANGER, [ADMIN]), false);
  });

  it('denies a site admin when the project HAS managers (fallback is not an override)', () => {
    assert.equal(isAuthorizedReviewer(configWithManagers, 'SEC', ADMIN, [ADMIN]), false);
  });

  it('authorizes a site admin when the project has NO managers', () => {
    assert.equal(isAuthorizedReviewer(configNoManagers, 'OPS', ADMIN, [ADMIN]), true);
  });

  it('denies everyone when neither managers nor site admins exist', () => {
    assert.equal(isAuthorizedReviewer(configNoManagers, 'OPS', STRANGER, []), false);
  });
});
