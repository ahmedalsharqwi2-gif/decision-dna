import { asApp, route } from '@forge/api';
import { DEFAULT_CONFIG } from '../domain/config';
import { configKey, decisionKey } from '../domain/keys';
import { ENTITY, type DecisionRecord, type DriftConfig, type EvidenceRecord } from '../domain/types';
import { evaluate } from '../drift/engine';
import type { DriftEvent, VersionSnapshot } from '../drift/events';
import { SignalWriter } from '../registry/signal-writer';
import type { EntityStore } from '../storage/entity-store';
import type { ConfluencePageEventPayload, JiraIssueEventPayload, JiraVersionEventPayload } from './payloads';
import { withBackoff } from './retry';
import { KvsEntityStore } from './storage-adapter';

/**
 * Forge trigger handlers. These are the only functions that see raw product
 * payloads; they normalize them into DriftEvents and run the deterministic
 * engine. Integration-tested on the dev site (M4); the engine they call is
 * fully unit-tested locally.
 *
 * Jira/Confluence payload content is untrusted data: it only ever feeds the
 * deterministic rules, never an LLM.
 */

export interface VersionReader {
  getVersion(versionId: string): Promise<VersionSnapshot>;
}

/** Reads version state through the Jira REST API as the app. */
export const jiraVersionReader: VersionReader = {
  async getVersion(versionId: string): Promise<VersionSnapshot> {
    const res = await withBackoff(() => asApp().requestJira(route`/rest/api/3/version/${versionId}`));
    const body = (await res.json()) as { id: string; name: string; releaseDate?: string };
    return { id: body.id, name: body.name, releaseDate: body.releaseDate ?? null };
  },
};

async function loadConfig(store: EntityStore): Promise<DriftConfig> {
  const stored = await store.get<Partial<DriftConfig>>('config', configKey('drift'));
  return { ...DEFAULT_CONFIG, ...(stored ?? {}) };
}

async function decisionsForIssue(store: EntityStore, issueKey: string): Promise<{ decisionId: string; projectKey: string }[]> {
  const rows = await store.queryByAttribute<EvidenceRecord>(ENTITY.evidence, 'refId', issueKey);
  const seen = new Map<string, string>();
  for (const r of rows) {
    if (r.value.projectKey) seen.set(r.value.decisionId, r.value.projectKey);
  }
  return [...seen.entries()].map(([decisionId, projectKey]) => ({ decisionId, projectKey }));
}

async function watchedDecisions(store: EntityStore, config: DriftConfig): Promise<{ decisionId: string; projectKey: string; record: DecisionRecord }[]> {
  const out: { decisionId: string; projectKey: string; record: DecisionRecord }[] = [];
  for (const projectKey of config.watchedProjects) {
    const rows = await store.queryByPartition<DecisionRecord>(ENTITY.decision, 'by-project-status', projectKey);
    for (const r of rows) {
      const parts = r.key.split('#');
      const decisionId = parts[parts.length - 1]!;
      out.push({ decisionId, projectKey, record: r.value });
    }
  }
  return out;
}

async function runForDecision(
  store: EntityStore,
  writer: SignalWriter,
  projectKey: string,
  decisionId: string,
  decision: DecisionRecord,
  event: DriftEvent,
  config: DriftConfig,
  now: string,
): Promise<void> {
  const evRows = await store.queryByPartition<EvidenceRecord>(ENTITY.evidence, 'by-decision', decisionId);
  const result = evaluate(decisionId, decision, evRows.map((r) => r.value), event, config, now);
  const outcome = await writer.writeFindings(projectKey, decisionId, [...result.confirmed, ...result.potential], now);
  if (outcome.written.length > 0) {
    console.log(
      `decision-dna: ${outcome.written.length} new signal(s) for decision ${decisionId} ` +
        `(${outcome.written.map((f) => `${f.ruleId}:${f.kind}`).join(', ')})`,
    );
  }
}

export async function issueEvents(event: JiraIssueEventPayload): Promise<void> {
  if (event.selfGenerated) return;
  const store = new KvsEntityStore();
  const config = await loadConfig(store);
  const now = event.timestamp ? new Date(event.timestamp).toISOString() : new Date().toISOString();
  const issueKey = event.issue.key;

  let driftEvent: DriftEvent;
  if (event.eventType === 'avi:jira:created:issue') {
    driftEvent = { kind: 'issue-created', issueKey, at: now };
  } else if (event.eventType === 'avi:jira:deleted:issue') {
    driftEvent = { kind: 'issue-deleted', issueKey, at: now };
  } else if (event.eventType === 'avi:jira:commented:issue') {
    driftEvent = {
      kind: 'issue-commented',
      issueKey,
      at: now,
      commentId: event.comment?.id ?? 'unknown',
      body: event.comment?.body ?? '',
    };
  } else {
    driftEvent = {
      kind: 'issue-updated',
      issueKey,
      at: now,
      changelog: (event.changelog?.items ?? []).map((i) => ({ field: i.field, from: i.fromString ?? null, to: i.toString ?? null })),
    };
  }

  const writer = new SignalWriter(store);
  for (const { decisionId, projectKey } of await decisionsForIssue(store, issueKey)) {
    const decision = await store.get<DecisionRecord>(ENTITY.decision, decisionKey(projectKey, decisionId));
    if (!decision) continue;
    await runForDecision(store, writer, projectKey, decisionId, decision, driftEvent, config, now);
  }
}

export async function versionEvents(event: JiraVersionEventPayload): Promise<void> {
  if (event.selfGenerated) return;
  const store = new KvsEntityStore();
  const config = await loadConfig(store);
  const now = new Date().toISOString();
  const driftEvent: DriftEvent = {
    kind: 'version-updated',
    at: now,
    version: {
      id: event.version.id,
      name: event.version.name ?? event.version.id,
      releaseDate: event.version.releaseDate ?? null,
    },
  };
  const writer = new SignalWriter(store);
  for (const d of await watchedDecisions(store, config)) {
    await runForDecision(store, writer, d.projectKey, d.decisionId, d.record, driftEvent, config, now);
  }
}

export async function pageEvents(event: ConfluencePageEventPayload): Promise<void> {
  if (event.selfGenerated || !event.content?.id) return;
  const store = new KvsEntityStore();
  const config = await loadConfig(store);
  const now = event.eventCreatedDate ?? new Date().toISOString();
  const pageId = event.content.id;
  const driftEvent: DriftEvent = {
    kind: event.eventType === 'avi:confluence:created:page' ? 'page-created' : 'page-updated',
    pageId,
    at: now,
  };
  const writer = new SignalWriter(store);
  // Fast path: decisions whose source page is this page (simple index).
  const direct = await store.queryByAttribute<DecisionRecord>(ENTITY.decision, 'sourcePageId', pageId);
  const handled = new Set<string>();
  for (const r of direct) {
    const parts = r.key.split('#');
    const projectKey = parts[1]!;
    const decisionId = parts[parts.length - 1]!;
    handled.add(decisionId);
    await runForDecision(store, writer, projectKey, decisionId, r.value, driftEvent, config, now);
  }
  // Assumptions may reference other pages; scan watched projects (bounded set).
  for (const d of await watchedDecisions(store, config)) {
    if (handled.has(d.decisionId)) continue;
    if (!d.record.assumptions.some((a) => a.evidenceRef === pageId)) continue;
    await runForDecision(store, writer, d.projectKey, d.decisionId, d.record, driftEvent, config, now);
  }
}

export async function sweep(): Promise<void> {
  const store = new KvsEntityStore();
  const config = await loadConfig(store);
  const now = new Date().toISOString();
  const decisions = await watchedDecisions(store, config);

  const versionIds = new Set<string>();
  for (const d of decisions) {
    for (const c of d.record.conditions) {
      if (c.kind === 'release-scope' && c.versionId) versionIds.add(c.versionId);
    }
  }
  const versions: VersionSnapshot[] = [];
  for (const id of versionIds) {
    versions.push(await jiraVersionReader.getVersion(id));
  }

  const writer = new SignalWriter(store);
  const driftEvent: DriftEvent = { kind: 'sweep', at: now, versions };
  for (const d of decisions) {
    await runForDecision(store, writer, d.projectKey, d.decisionId, d.record, driftEvent, config, now);
  }
}
