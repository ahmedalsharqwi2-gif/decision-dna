import { asApp, route } from '@forge/api';
import { assertNoEmptyStrings } from '../domain/keys';
import type { Severity } from '../domain/types';

/**
 * Jira review-issue creation.
 *
 * Hard rule from the brief: a Jira review issue is created ONLY after a
 * manager confirms a drift signal. The gating lives in
 * src/approval/service.ts; this module only builds the payload (pure,
 * unit-tested) and performs the asApp POST (integration-pending).
 *
 * The issue is created asApp so it is attributable to the app, not to the
 * manager who confirmed; the manager is recorded in the audit chain and in
 * the issue description.
 */

export interface ReviewIssueInput {
  projectKey: string;
  decisionId: string;
  decisionTitle: string;
  ruleId: string;
  severity: Severity;
  signalSummary: string;
  riskScore: number;
  /** accountId of the manager whose confirmation authorized this issue. */
  confirmedBy: string;
}

export interface CreateIssuePayload {
  fields: {
    project: { key: string };
    summary: string;
    description: unknown; // Atlassian Document Format
    issuetype: { name: string };
    labels: string[];
  };
}

const adfParagraph = (text: string) => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

const adfFactList = (facts: [string, string][]) => ({
  type: 'bulletList',
  content: facts.map(([label, value]) => ({
    type: 'listItem',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: `${label}: `, marks: [{ type: 'strong' }] },
          { type: 'text', text: value },
        ],
      },
    ],
  })),
});

export function buildReviewIssuePayload(input: ReviewIssueInput): CreateIssuePayload {
  const summary = `[DecisionDNA] Drift review: ${input.decisionTitle}`;
  const description = {
    type: 'doc',
    version: 1,
    content: [
      adfParagraph(
        'A manager confirmed decision drift. This issue tracks the remediation review.',
      ),
      adfFactList([
        ['Decision', `${input.decisionTitle} (${input.decisionId})`],
        ['Rule', input.ruleId],
        ['Severity', input.severity],
        ['Risk score', String(input.riskScore)],
        ['Signal', input.signalSummary],
        ['Confirmed by (accountId)', input.confirmedBy],
      ]),
      adfParagraph(
        'Created by DecisionDNA as the app, after explicit manager confirmation.',
      ),
    ],
  };
  const payload: CreateIssuePayload = {
    fields: {
      project: { key: input.projectKey },
      summary,
      description,
      issuetype: { name: 'Task' },
      labels: ['decision-dna', 'drift-review'],
    },
  };
  // Storage constraint discipline carries over to issue text we generate.
  assertNoEmptyStrings(
    {
      summary,
      projectKey: input.projectKey,
      decisionTitle: input.decisionTitle,
      ruleId: input.ruleId,
      severity: input.severity,
      signalSummary: input.signalSummary,
      confirmedBy: input.confirmedBy,
    },
    'issuePayload',
  );
  return payload;
}

export type ReviewIssueCreator = (payload: CreateIssuePayload) => Promise<{ issueKey: string }>;

/**
 * Production creator: POST /rest/api/3/issue asApp.
 * Integration-pending: exercised only on a real site (needs write:jira-work).
 */
export const createReviewIssueAsApp: ReviewIssueCreator = async (payload) => {
  const response = await asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Jira issue creation failed with status ${response.status}`);
  }
  const body = (await response.json()) as { key?: string };
  if (!body.key) throw new Error('Jira issue creation returned no issue key');
  return { issueKey: body.key };
};
