import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAuthorizedReviewer, routeForProject } from '../src/approval/authz';
import { DEFAULT_CONFIG } from '../src/domain/config';
import type { DriftConfig } from '../src/domain/types';
import { effectiveFallbackReviewerIds } from '../src/install/fallback';

const INSTALLER = 'acct-installer';
const EXPLICIT = 'acct-explicit-fallback';

describe('installer as default fallback reviewer', () => {
  it('explicit config always wins over the installer default', () => {
    assert.deepEqual(
      effectiveFallbackReviewerIds({ fallbackReviewerIds: [EXPLICIT] }, INSTALLER),
      [EXPLICIT],
    );
  });

  it('falls back to the installer when no fallback reviewers are configured', () => {
    assert.deepEqual(effectiveFallbackReviewerIds({ fallbackReviewerIds: [] }, INSTALLER), [INSTALLER]);
  });

  it('stays empty when there is no config and no captured installer', () => {
    assert.deepEqual(effectiveFallbackReviewerIds({ fallbackReviewerIds: [] }, null), []);
  });

  it('end-to-end: a manager-less project routes to the installer and only the installer can act', () => {
    const config: DriftConfig = {
      ...DEFAULT_CONFIG,
      watchedProjects: ['OPS'],
      managersByProject: {},
      fallbackReviewerIds: effectiveFallbackReviewerIds({ fallbackReviewerIds: [] }, INSTALLER),
    };
    const routing = routeForProject(config, 'OPS');
    assert.equal(routing.route, 'fallback');
    assert.deepEqual(routing.recipientIds, [INSTALLER]);
    assert.equal(isAuthorizedReviewer(config, 'OPS', INSTALLER), true);
    assert.equal(isAuthorizedReviewer(config, 'OPS', 'acct-stranger'), false);
  });

  it('end-to-end: a project WITH managers never falls through to the installer', () => {
    const config: DriftConfig = {
      ...DEFAULT_CONFIG,
      watchedProjects: ['SEC'],
      managersByProject: { SEC: ['acct-manager'] },
      fallbackReviewerIds: effectiveFallbackReviewerIds({ fallbackReviewerIds: [] }, INSTALLER),
    };
    assert.equal(routeForProject(config, 'SEC').route, 'manager');
    assert.equal(isAuthorizedReviewer(config, 'SEC', INSTALLER), false);
  });
});
