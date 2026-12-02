import { reviewKey } from '../domain/keys';
import { ENTITY, type ReviewRecord } from '../domain/types';
import type { EntityStore } from '../storage/entity-store';
import { RegistryService } from './service';

/**
 * Decision timeline (section 6): a chronological projection of everything
 * that happened to a decision, assembled from the stored audit chain and the
 * review records it references. Nothing is synthesized: every event here
 * traces to a stored audit entry, and entries that name a Jira review issue
 * carry it as a navigable source reference.
 */

export interface TimelineEvent {
  at: string;
  type:
    | 'created'
    | 'updated'
    | 'status-change'
    | 'evidence-linked'
    | 'assumption-updated'
    | 'signal-raised'
    | 'risk-recalculated'
    | 'review-requested'
    | 'review-confirmed'
    | 'dismissed'
    | 'verdict-recorded'
    | 'superseded';
  actorId: string;
  summary: string;
  /** Navigable source record, when one exists. */
  sourceRef?: { type: 'jira-issue' | 'confluence-page' | 'decision'; id: string };
}

const ACTION_TO_TYPE: Record<string, TimelineEvent['type']> = {
  created: 'created',
  updated: 'updated',
  'status-change': 'status-change',
  'assumption-updated': 'assumption-updated',
  'review-requested': 'review-requested',
  'review-approved': 'review-confirmed',
  'alert-dismissed': 'dismissed',
  'verdict-recorded': 'verdict-recorded',
  'signal-raised': 'signal-raised',
  'risk-recalculated': 'risk-recalculated',
  superseded: 'superseded',
};

export async function buildTimeline(
  store: EntityStore,
  projectKey: string,
  decisionId: string,
): Promise<TimelineEvent[]> {
  const registry = new RegistryService(store);
  const chain = await registry.getAuditChain(decisionId);

  // Reviews referenced by workflow entries, for Jira issue source links.
  const events: TimelineEvent[] = [];
  for (const entry of chain) {
    let type = ACTION_TO_TYPE[entry.action] ?? 'updated';
    if (entry.action === 'updated' && entry.field === 'evidence') type = 'evidence-linked';
    const event: TimelineEvent = {
      at: entry.at,
      type,
      actorId: entry.actorId,
      summary: entry.summary,
    };
    const issueMatch = /Jira review issue ([A-Z][A-Z0-9]+-\d+)/.exec(entry.summary)
      ?? /\(Jira issue ([A-Z][A-Z0-9]+-\d+)\)/.exec(entry.summary);
    if (issueMatch) {
      event.sourceRef = { type: 'jira-issue', id: issueMatch[1]! };
    }
    events.push(event);
  }

  // Attach review Jira issue keys to confirm events even when the summary
  // format changes: read the review records for this decision's signals.
  const registrySignals = await store.queryByPartition<{ key?: never } & Record<string, never>>(ENTITY.driftSignal, 'by-decision', decisionId);
  for (const row of registrySignals) {
    const signalId = row.key.split('#')[2]!;
    const review = await store.get<ReviewRecord>(ENTITY.review, reviewKey(signalId));
    if (!review?.jiraIssueKey) continue;
    for (const event of events) {
      if (event.type === 'review-confirmed' && !event.sourceRef && event.summary.includes(signalId)) {
        event.sourceRef = { type: 'jira-issue', id: review.jiraIssueKey };
      }
    }
  }

  return events.sort((a, b) => a.at.localeCompare(b.at));
}
