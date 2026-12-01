import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRegisterInput } from '../src/capture/register-input';

describe('register-decision input parsing', () => {
  it('parses a full payload', () => {
    const out = parseRegisterInput({
      title: '  Ship v2  ',
      assumptions: ['Capacity stays at 2', 'API v1 frozen', ''],
      reviewDeadline: '2027-01-15',
    });
    assert.equal(out.title, 'Ship v2');
    assert.deepEqual(out.assumptions, [
      { id: 'a-1', statement: 'Capacity stays at 2', status: 'valid' },
      { id: 'a-2', statement: 'API v1 frozen', status: 'valid' },
    ]);
    assert.equal(out.reviewDeadline, '2027-01-15');
  });

  it('accepts newline-separated assumptions text', () => {
    const out = parseRegisterInput({ title: 'T', assumptions: 'one\ntwo\n\nthree' });
    assert.equal(out.assumptions.length, 3);
  });

  it('requires a non-empty title', () => {
    assert.throws(() => parseRegisterInput({ title: '   ' }), /title is required/);
    assert.throws(() => parseRegisterInput({}), /title is required/);
  });

  it('rejects an unparseable deadline', () => {
    assert.throws(() => parseRegisterInput({ title: 'T', reviewDeadline: 'not-a-date' }), /not a parseable date/);
  });

  it('omits the deadline when blank and never emits empty-string assumptions', () => {
    const out = parseRegisterInput({ title: 'T', assumptions: ['', '   '], reviewDeadline: '  ' });
    assert.equal(out.reviewDeadline, undefined);
    assert.equal(out.assumptions.length, 0);
  });
});
