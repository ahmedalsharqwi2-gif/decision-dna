import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { asStringId, parseEventTime } from '../src/forge/parse';

describe('parseEventTime (fixture-vs-reality regression)', () => {
  it('parses a numeric epoch-milliseconds string (the real Jira payload shape)', () => {
    assert.equal(parseEventTime('1764643200000'), new Date(1764643200000).toISOString());
  });

  it('parses a numeric epoch-milliseconds value', () => {
    assert.equal(parseEventTime(1764643200000), new Date(1764643200000).toISOString());
  });

  it('parses epoch seconds (number and string)', () => {
    assert.equal(parseEventTime(1764643200), new Date(1764643200000).toISOString());
    assert.equal(parseEventTime('1764643200'), new Date(1764643200000).toISOString());
  });

  it('parses an ISO string', () => {
    assert.equal(parseEventTime('2026-12-02T01:00:00.000Z'), '2026-12-02T01:00:00.000Z');
  });

  it('falls back to now for a missing timestamp', () => {
    const before = Date.now();
    const out = parseEventTime(undefined);
    const after = Date.now();
    const t = new Date(out).getTime();
    assert.ok(t >= before && t <= after, `fallback ${out} not within now window`);
  });

  it('falls back to now for an invalid string instead of throwing RangeError', () => {
    const out = parseEventTime('not-a-date');
    assert.ok(!Number.isNaN(new Date(out).getTime()));
    assert.ok(Math.abs(Date.now() - new Date(out).getTime()) < 60_000);
  });

  it('falls back to now for an empty string, null and garbage types', () => {
    for (const v of ['', '   ', null, {}, []]) {
      const out = parseEventTime(v);
      assert.ok(!Number.isNaN(new Date(out).getTime()), `expected valid fallback for ${String(v)}`);
    }
  });
});

describe('asStringId', () => {
  it('passes strings through and coerces numbers', () => {
    assert.equal(asStringId('65686'), '65686');
    assert.equal(asStringId(65686), '65686');
    assert.equal(asStringId('PAY-1'), 'PAY-1');
  });

  it('rejects missing and empty values', () => {
    assert.equal(asStringId(undefined), null);
    assert.equal(asStringId(null), null);
    assert.equal(asStringId(''), null);
    assert.equal(asStringId('   '), null);
  });
});
