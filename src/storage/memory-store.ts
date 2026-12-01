import { assertValidKey } from '../domain/keys';
import type { EntityStore } from './entity-store';

/**
 * In-memory EntityStore for unit tests. Mirrors platform behavior:
 * - key validation with the same regex/length rules
 * - FAIL_IF_EXISTS conflict semantics
 * - deep-copied values (the real store serializes to JSON)
 * - key-ordered query results
 */
export class InMemoryEntityStore implements EntityStore {
  private data = new Map<string, Map<string, string>>();

  private table(entity: string): Map<string, string> {
    let t = this.data.get(entity);
    if (!t) {
      t = new Map();
      this.data.set(entity, t);
    }
    return t;
  }

  async get<T>(entity: string, key: string): Promise<T | null> {
    assertValidKey(key);
    const raw = this.table(entity).get(key);
    return raw === undefined ? null : (JSON.parse(raw) as T);
  }

  async set(entity: string, key: string, value: object, opts?: { failIfExists?: boolean }): Promise<'written' | 'skipped'> {
    assertValidKey(key);
    const t = this.table(entity);
    if (opts?.failIfExists && t.has(key)) return 'skipped';
    t.set(key, JSON.stringify(value));
    return 'written';
  }

  async delete(entity: string, key: string): Promise<void> {
    assertValidKey(key);
    this.table(entity).delete(key);
  }

  async queryByPartition<T>(entity: string, index: string, partitionValue: string): Promise<{ key: string; value: T }[]> {
    // The in-memory store does not model manifest indexes; callers in tests
    // use index names that map to the attribute of the same meaning. We match
    // on the attribute named by the partition attribute of the index, which
    // for our schema is derivable from the index name map below.
    const attr = PARTITION_ATTRIBUTE[index];
    if (!attr) throw new Error(`InMemoryEntityStore: unknown index ${index}`);
    return this.filterBy<T>(entity, (v) => (v as Record<string, unknown>)[attr] === partitionValue);
  }

  async queryByAttribute<T>(entity: string, attribute: string, value: string): Promise<{ key: string; value: T }[]> {
    return this.filterBy<T>(entity, (v) => (v as Record<string, unknown>)[attribute] === value);
  }

  private filterBy<T>(entity: string, pred: (v: unknown) => boolean): { key: string; value: T }[] {
    const out: { key: string; value: T }[] = [];
    const keys = [...this.table(entity).keys()].sort();
    for (const key of keys) {
      const value = JSON.parse(this.table(entity).get(key)!) as T;
      if (pred(value)) out.push({ key, value });
    }
    return out;
  }
}

/** Index name -> partition attribute, mirroring manifest.yml. */
const PARTITION_ATTRIBUTE: Record<string, string> = {
  'by-project-status': 'projectKey',
  'by-review-deadline': 'status',
  'by-decision': 'decisionId',
  'by-state': 'state',
  'by-signal': 'signalId',
};
