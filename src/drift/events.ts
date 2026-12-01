/**
 * Normalized event model consumed by the drift engine.
 *
 * Handlers in src/forge/handlers.ts map verified Atlassian event payloads
 * onto this shape; the engine itself never sees raw product payloads, so the
 * rules stay pure and unit-testable.
 */

export interface ChangelogItem {
  /** Jira changelog field name, e.g. "status", "Fix Version", "Link", "Flagged". */
  field: string;
  from: string | null;
  to: string | null;
}

export interface VersionSnapshot {
  id: string;
  name: string;
  releaseDate: string | null;
}

export type DriftEvent =
  | { kind: 'issue-created'; issueKey: string; at: string }
  | { kind: 'issue-updated'; issueKey: string; at: string; changelog: ChangelogItem[] }
  | { kind: 'issue-deleted'; issueKey: string; at: string }
  | { kind: 'issue-commented'; issueKey: string; at: string; commentId: string; body: string }
  | { kind: 'version-updated'; at: string; version: VersionSnapshot }
  | { kind: 'page-created'; pageId: string; at: string }
  | { kind: 'page-updated'; pageId: string; at: string }
  | { kind: 'sweep'; at: string; versions: VersionSnapshot[] };
