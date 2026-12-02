import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { paginateAll } from '../src/forge/storage-adapter';

/**
 * Section 13: sweeps and registry reads must follow cursors across every
 * page, never stop at the first getMany() page.
 */
describe('storage cursor pagination', () => {
  it('collects rows across multiple pages until nextCursor is exhausted', async () => {
    const pages = [
      { results: [{ key: 'a', value: 1 }, { key: 'b', value: 2 }], nextCursor: 'c1' },
      { results: [{ key: 'c', value: 3 }], nextCursor: 'c2' },
      { results: [{ key: 'd', value: 4 }, { key: 'e', value: 5 }], nextCursor: undefined },
    ];
    const seen: (string | undefined)[] = [];
    const rows = await paginateAll<number>(async (cursor) => {
      seen.push(cursor);
      const page = pages.shift();
      assert.ok(page, 'fetchPage called after pagination was exhausted');
      return page;
    });
    assert.deepEqual(seen, [undefined, 'c1', 'c2']);
    assert.deepEqual(rows.map((r) => r.key), ['a', 'b', 'c', 'd', 'e']);
  });

  it('returns a single page unchanged when there is no cursor', async () => {
    const rows = await paginateAll<string>(async () => ({
      results: [{ key: 'only', value: 'v' }],
      nextCursor: undefined,
    }));
    assert.deepEqual(rows, [{ key: 'only', value: 'v' }]);
  });

  it('returns an empty list for an empty first page', async () => {
    const rows = await paginateAll<string>(async () => ({ results: [], nextCursor: undefined }));
    assert.deepEqual(rows, []);
  });

  it('propagates fetcher errors instead of silently returning partial data', async () => {
    let calls = 0;
    await assert.rejects(
      paginateAll(async () => {
        calls += 1;
        if (calls === 2) throw new Error('kvs unavailable');
        return { results: [{ key: 'a', value: 1 }], nextCursor: 'c1' };
      }),
      /kvs unavailable/,
    );
  });
});
