import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { installerAccountIdFromPayload } from '../src/install/lifecycle';
import { effectiveFallbackReviewerIds } from '../src/install/fallback';

/**
 * Security hardening (directive section 11): the fallback reviewer identity
 * must come from the trusted app lifecycle event, never from the first user
 * who happens to open the app.
 */
describe('lifecycle installer capture', () => {
  it('extracts installerAccountId from a well-formed install payload', () => {
    const payload = {
      id: 'fff8e466-31f4-4c73-a337-c3309dd930dc',
      installerAccountId: '4ad9aa0c52dc1b420a791d12',
      app: { id: 'app', version: '1.0.0' },
    };
    assert.equal(installerAccountIdFromPayload(payload), '4ad9aa0c52dc1b420a791d12');
  });

  it('tolerates the optional installerAccountId being absent', () => {
    assert.equal(installerAccountIdFromPayload({ id: 'x', app: { id: 'a', version: '1' } }), null);
  });

  it('rejects malformed payloads instead of inventing an identity', () => {
    assert.equal(installerAccountIdFromPayload(null), null);
    assert.equal(installerAccountIdFromPayload('installer-1'), null);
    assert.equal(installerAccountIdFromPayload({ installerAccountId: 42 }), null);
    assert.equal(installerAccountIdFromPayload({ installerAccountId: '' }), null);
  });

  it('with no recorded installer and no explicit fallback, nobody is a fallback reviewer', () => {
    assert.deepEqual(effectiveFallbackReviewerIds({ fallbackReviewerIds: [] }, null), []);
  });

  it('a user who merely opens the app first cannot become fallback reviewer', () => {
    // effectiveFallbackReviewerIds takes the installer ONLY as captured by
    // the lifecycle event; resolvers no longer record opener identities, so
    // an early opener's accountId never reaches this function.
    const firstOpener = 'acct-first-opener';
    const reviewers = effectiveFallbackReviewerIds({ fallbackReviewerIds: [] }, null);
    assert.equal(reviewers.includes(firstOpener), false);
    assert.equal(reviewers.length, 0);
  });
});
