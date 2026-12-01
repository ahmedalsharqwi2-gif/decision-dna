import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertAcyclic, collectDownstream, detectCycle } from '../src/registry/dependencies';

describe('dependency graph', () => {
  it('passes an acyclic graph', () => {
    const edges = new Map([
      ['A', ['B']],
      ['B', ['C']],
      ['C', []],
    ]);
    assert.equal(detectCycle('A', edges), null);
    assert.doesNotThrow(() => assertAcyclic('A', edges));
  });

  it('detects a direct cycle with its path', () => {
    const edges = new Map([
      ['A', ['B']],
      ['B', ['C']],
      ['C', ['A']],
    ]);
    const cycle = detectCycle('A', edges);
    assert.deepEqual(cycle, ['A', 'B', 'C', 'A']);
    assert.throws(() => assertAcyclic('A', edges), /Cyclic decision dependency/);
  });

  it('detects a self-loop', () => {
    const edges = new Map([['A', ['A']]]);
    assert.deepEqual(detectCycle('A', edges), ['A', 'A']);
  });

  it('downstream traversal terminates on cyclic graphs and returns the closure', () => {
    // B and C depend on A; D depends on C; plus a B<->C cycle elsewhere.
    const dependents = new Map([
      ['A', ['B', 'C']],
      ['C', ['D']],
      ['B', ['C']],
    ]);
    const out = collectDownstream('A', dependents);
    assert.deepEqual([...out].sort(), ['B', 'C', 'D']);
  });

  it('returns an empty set for a leaf decision', () => {
    assert.equal(collectDownstream('Z', new Map()).size, 0);
  });
});
