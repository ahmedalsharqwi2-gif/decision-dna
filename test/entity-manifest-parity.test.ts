import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import YAML from 'yaml';
import { ENTITY } from '../src/domain/types';

/**
 * Regression guard for the dev-site MISSING_ENTITY failure: every Custom
 * Entity Store name the code touches must be declared under
 * app.storage.entities in manifest.yml, and every index the code queries must
 * be declared on that entity. Undeclared entities 404 at runtime on a real
 * site while passing every local test against the in-memory store - this test
 * closes that gap by reading the actual manifest.
 *
 * Config and installer records deliberately use the TOP-LEVEL kvs store
 * (kvs.get/kvs.set, storage:app scope), which needs no manifest declaration;
 * only kvs.entity(name) usage and EntityStore call sites are checked here.
 */

// Tests run via `npm test` from the project root; compiled output lives in dist/.
const ROOT = process.cwd();

interface ManifestEntity {
  name: string;
  indexes?: (string | { name: string })[];
}

function declaredEntities(): Map<string, Set<string>> {
  const manifest = YAML.parse(readFileSync(join(ROOT, 'manifest.yml'), 'utf8')) as {
    app: { storage: { entities: ManifestEntity[] } };
  };
  const out = new Map<string, Set<string>>();
  for (const e of manifest.app.storage.entities) {
    const indexes = new Set<string>();
    for (const i of e.indexes ?? []) indexes.add(typeof i === 'string' ? i : i.name);
    out.set(e.name, indexes);
  }
  return out;
}

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (entry.name.endsWith('.ts')) yield full;
  }
}

const ENTITY_REF = /^[A-Za-z]+$/;

/** Collects every (entity, index?) pair used at EntityStore call sites and kvs.entity() calls. */
function collectUsages(): { entity: string; index: string | null; file: string }[] {
  const usages: { entity: string; index: string | null; file: string }[] = [];
  const entityValues = ENTITY as Record<string, string>;
  const resolve = (token: string): string => (ENTITY_REF.test(token) && token in entityValues ? entityValues[token]! : token);
  for (const dir of ['src', 'test']) {
    for (const file of sourceFiles(join(ROOT, dir))) {
      if (file.endsWith('entity-manifest-parity.test.ts')) continue; // never scan self
      const text = readFileSync(file, 'utf8');
      for (const re of [
        /kvs\.entity\(\s*'([^']+)'/g,
        /\.(?:get|set|delete)\s*(?:<[^(]*>)?\(\s*(?:ENTITY\.(\w+)|'([^']+)')/g,
      ]) {
        for (const m of text.matchAll(re)) {
          const token = m[1] ?? m[2];
          if (token) usages.push({ entity: resolve(token), index: null, file });
        }
      }
      for (const re of [
        /\.queryByPartition\s*(?:<[^(]*>)?\(\s*(?:ENTITY\.(\w+)|'([^']+)')\s*,\s*'([^']+)'/g,
        /\.queryByAttribute\s*(?:<[^(]*>)?\(\s*(?:ENTITY\.(\w+)|'([^']+)')\s*,\s*'([^']+)'/g,
      ]) {
        for (const m of text.matchAll(re)) {
          const token = m[1] ?? m[2];
          const index = m[3];
          if (token && index) usages.push({ entity: resolve(token), index, file });
        }
      }
    }
  }
  return usages;
}

describe('entity/manifest parity (MISSING_ENTITY regression)', () => {
  const declared = declaredEntities();
  const usages = collectUsages();

  it('declares exactly the entities in the domain ENTITY map', () => {
    assert.deepEqual([...declared.keys()].sort(), Object.values(ENTITY).sort());
  });

  it('found entity usages to check (guard against a silently empty scan)', () => {
    assert.ok(usages.length >= 20, `only ${usages.length} usages found - scanner is broken`);
  });

  it('every entity name used in code is declared in the manifest', () => {
    const bad = usages.filter((u) => !declared.has(u.entity));
    assert.deepEqual(bad.map((u) => `${u.entity} in ${u.file}`), []);
  });

  it('every queried index is declared on its entity', () => {
    const bad = usages.filter((u) => u.index !== null && !(declared.get(u.entity)?.has(u.index) ?? false));
    assert.deepEqual(bad.map((u) => `${u.entity}.${u.index} in ${u.file}`), []);
  });
});
