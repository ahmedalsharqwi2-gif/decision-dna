import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildReviewIssuePayload } from '../src/approval/issue-creator';

const input = {
  projectKey: 'SEC',
  decisionId: 'd-1',
  decisionTitle: 'Ship v2 by March',
  ruleId: 'R-REOPEN',
  severity: 'high' as const,
  signalSummary: 'Evidence issue SEC-42 reopened',
  riskScore: 75,
  confirmedBy: 'acct-manager',
};

describe('review issue payload', () => {
  it('targets the project as a Task with the DecisionDNA labels', () => {
    const p = buildReviewIssuePayload(input);
    assert.equal(p.fields.project.key, 'SEC');
    assert.equal(p.fields.issuetype.name, 'Task');
    assert.deepEqual(p.fields.labels, ['decision-dna', 'drift-review']);
  });

  it('summary names the decision', () => {
    const p = buildReviewIssuePayload(input);
    assert.ok(p.fields.summary.includes('Ship v2 by March'));
    assert.ok(p.fields.summary.startsWith('[DecisionDNA]'));
  });

  it('description is a valid ADF doc containing the key facts', () => {
    const p = buildReviewIssuePayload(input);
    const doc = p.fields.description as { type: string; version: number; content: unknown[] };
    assert.equal(doc.type, 'doc');
    assert.equal(doc.version, 1);
    assert.ok(doc.content.length >= 3);
    const text = JSON.stringify(doc);
    for (const fact of ['R-REOPEN', 'high', '75', 'SEC-42 reopened', 'acct-manager']) {
      assert.ok(text.includes(fact), `ADF mentions ${fact}`);
    }
  });

  it('rejects empty-string facts instead of emitting broken content', () => {
    assert.throws(() => buildReviewIssuePayload({ ...input, decisionTitle: '  ' }), /Empty string/);
  });
});
