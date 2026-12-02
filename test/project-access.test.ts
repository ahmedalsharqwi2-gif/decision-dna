import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeProjectAccessChecker } from '../src/forge/project-access';

/**
 * Section 11: cross-project disclosure - stored decision data is returned
 * only when the caller can browse the owning project in Jira itself.
 */
describe('project access gate', () => {
  const checker = (statuses: Record<string, number>) =>
    makeProjectAccessChecker(async (key) => {
      const status = statuses[key];
      if (status === undefined) throw new Error('network down');
      return { status };
    });

  it('allows projects the user can browse (200)', async () => {
    const c = checker({ PAY: 200 });
    assert.equal(await c.canBrowseProject('PAY'), true);
    await c.assertProjectAccess('PAY');
  });

  it('denies 403 and 404 alike, without distinguishing them to the caller', async () => {
    const c = checker({ SECRET: 403, GONE: 404 });
    assert.equal(await c.canBrowseProject('SECRET'), false);
    assert.equal(await c.canBrowseProject('GONE'), false);
    await assert.rejects(c.assertProjectAccess('SECRET'), /Access denied/);
    await assert.rejects(c.assertProjectAccess('GONE'), /Access denied/);
  });

  it('fails closed when Jira is unreachable', async () => {
    const c = checker({});
    assert.equal(await c.canBrowseProject('ANY'), false);
    await assert.rejects(c.assertProjectAccess('ANY'), /Access denied/);
  });

  it('filterAccessibleProjects keeps only browsable projects', async () => {
    const c = checker({ PAY: 200, SEC: 403, OPS: 200 });
    assert.deepEqual(await c.filterAccessibleProjects(['PAY', 'SEC', 'OPS']), ['PAY', 'OPS']);
  });
});

describe('project access diagnostics', () => {
  it('checkProjects distinguishes allowed, denied and errored', async () => {
    const logs: string[] = [];
    const c = makeProjectAccessChecker(async (key) => {
      if (key === 'DOWN') throw new Error('connect ECONNREFUSED');
      return { status: key === 'PAY' ? 200 : 403 };
    }, (m) => logs.push(m));
    const checks = await c.checkProjects(['PAY', 'SEC', 'DOWN']);
    assert.deepEqual(checks, [
      { key: 'PAY', outcome: 'allowed' },
      { key: 'SEC', outcome: 'denied' },
      { key: 'DOWN', outcome: 'error' },
    ]);
    assert.equal(logs.length, 2, 'denied and errored projects are logged');
    assert.ok(logs.some((m) => m.includes('DOWN') && m.includes('ECONNREFUSED')));
  });
});
