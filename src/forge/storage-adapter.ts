import { kvs, WhereConditions } from '@forge/kvs';
import type { EntityStore } from '../storage/entity-store';

/**
 * Production EntityStore over the verified @forge/kvs Custom Entity Store API:
 *   kvs.entity(name).set / .get / .delete
 *   kvs.entity(name).query().index(name, { partition }).getMany()
 *
 * Dedupe note: writes use keyPolicy FAIL_IF_EXISTS, but the exact conflict
 * error shape is confirmed in integration testing, so dedupe is anchored on a
 * read-before-write check; both paths resolve to 'skipped' and never double-
 * write. Not covered by local unit tests; verified on the dev site (M4).
 */
/**
 * Cursor-pagination helper: drives a page fetcher until nextCursor is
 * exhausted and returns every row. Exported so the multi-page contract
 * (section 13) is unit-testable without mocking @forge/kvs.
 */
export async function paginateAll<T>(
  fetchPage: (cursor?: string) => Promise<{ results: { key: string; value: T }[]; nextCursor?: string }>,
): Promise<{ key: string; value: T }[]> {
  const out: { key: string; value: T }[] = [];
  let cursor: string | undefined;
  do {
    const page = await fetchPage(cursor);
    for (const r of page.results) out.push({ key: r.key, value: r.value });
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

export class KvsEntityStore implements EntityStore {
  async get<T>(entity: string, key: string): Promise<T | null> {
    const result = (await kvs.entity(entity).get(key)) as T | undefined;
    return result === undefined ? null : result;
  }

  async set(entity: string, key: string, value: object, opts?: { failIfExists?: boolean }): Promise<'written' | 'skipped'> {
    if (opts?.failIfExists) {
      const existing = await kvs.entity(entity).get(key);
      if (existing !== undefined) return 'skipped';
    }
    try {
      await kvs
        .entity(entity)
        .set(key, value as Record<string, unknown>, { keyPolicy: opts?.failIfExists ? 'FAIL_IF_EXISTS' : 'OVERRIDE' });
      return 'written';
    } catch (err) {
      if (opts?.failIfExists && isConflictError(err)) return 'skipped';
      throw err;
    }
  }

  async delete(entity: string, key: string): Promise<void> {
    await kvs.entity(entity).delete(key);
  }

  async queryByPartition<T>(entity: string, index: string, partitionValue: string): Promise<{ key: string; value: T }[]> {
    return paginateAll<T>(async (cursor) => {
      let query = kvs
        .entity(entity)
        .query()
        .index(index, { partition: [partitionValue] })
        .limit(100);
      if (cursor) query = query.cursor(cursor);
      const page = await query.getMany();
      return { results: page.results as { key: string; value: T }[], nextCursor: page.nextCursor };
    });
  }

  async queryByAttribute<T>(entity: string, attribute: string, value: string): Promise<{ key: string; value: T }[]> {
    return paginateAll<T>(async (cursor) => {
      let query = kvs
        .entity(entity)
        .query()
        .index(attribute)
        .where(WhereConditions.equalTo(value))
        .limit(100);
      if (cursor) query = query.cursor(cursor);
      const page = await query.getMany();
      return { results: page.results as { key: string; value: T }[], nextCursor: page.nextCursor };
    });
  }
}

function isConflictError(err: unknown): boolean {
  if (err !== null && typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const status = typeof e.status === 'number' ? e.status : typeof e.statusCode === 'number' ? e.statusCode : null;
    if (status === 409 || status === 422) return true;
    if (typeof e.message === 'string' && /exist|conflict/i.test(e.message)) return true;
  }
  return false;
}
