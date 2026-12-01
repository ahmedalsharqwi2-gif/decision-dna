import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isRetryable, withBackoff } from '../src/forge/retry';

const noSleep = () => Promise.resolve();

describe('rate-limit backoff', () => {
  it('retries on 429 and then succeeds', async () => {
    let calls = 0;
    const result = await withBackoff(
      async () => {
        calls += 1;
        if (calls < 3) throw Object.assign(new Error('rate limited'), { status: 429 });
        return 'ok';
      },
      { sleep: noSleep, baseMs: 1 },
    );
    assert.equal(result, 'ok');
    assert.equal(calls, 3);
  });

  it('does not retry permanent client errors', async () => {
    let calls = 0;
    await assert.rejects(
      withBackoff(
        async () => {
          calls += 1;
          throw Object.assign(new Error('bad request'), { status: 400 });
        },
        { sleep: noSleep },
      ),
      /bad request/,
    );
    assert.equal(calls, 1);
  });

  it('gives up after the retry budget', async () => {
    let calls = 0;
    await assert.rejects(
      withBackoff(
        async () => {
          calls += 1;
          throw Object.assign(new Error('still limited'), { status: 429 });
        },
        { sleep: noSleep, retries: 2, baseMs: 1 },
      ),
      /still limited/,
    );
    assert.equal(calls, 3);
  });

  it('classifies retryable statuses', () => {
    assert.equal(isRetryable(Object.assign(new Error(), { status: 429 })), true);
    assert.equal(isRetryable(Object.assign(new Error(), { status: 503 })), true);
    assert.equal(isRetryable(Object.assign(new Error(), { status: 404 })), false);
    assert.equal(isRetryable(new Error('network')), false);
  });
});
