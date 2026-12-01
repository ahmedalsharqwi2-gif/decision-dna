/**
 * Minimal storage abstraction over the Forge Custom Entity Store.
 *
 * The production implementation (src/forge/storage-adapter.ts) maps these
 * operations onto verified @forge/kvs calls:
 *   set    -> kvs.entity(name).set(key, value, { keyPolicy })
 *   get    -> kvs.entity(name).get(key)
 *   delete -> kvs.entity(name).delete(key)
 *   query  -> kvs.entity(name).query().index(index, { partition }).getMany()
 *
 * Local unit tests use the in-memory implementation (memory-store.ts), so
 * the whole Tier 1 logic runs without an Atlassian site.
 */
export interface EntityStore {
  get<T>(entity: string, key: string): Promise<T | null>;
  set(entity: string, key: string, value: object, opts?: { failIfExists?: boolean }): Promise<'written' | 'skipped'>;
  delete(entity: string, key: string): Promise<void>;
  /**
   * Returns records whose index partition attribute equals partitionValue.
   * Results are ordered by key, matching the store's lexicographic ordering.
   */
  queryByPartition<T>(entity: string, index: string, partitionValue: string): Promise<{ key: string; value: T }[]>;
  /**
   * Returns records whose simple-index attribute equals value
   * (query().index(attr).where(WhereConditions.equalTo(value))).
   */
  queryByAttribute<T>(entity: string, attribute: string, value: string): Promise<{ key: string; value: T }[]>;
}
