/**
 * Minimal typings for Atlassian event payloads, matching the verified Forge
 * event references (developer.atlassian.com/platform/forge/events-reference).
 * Only fields the handlers actually read are declared.
 */

export interface JiraIssueEventPayload {
  eventType: string;
  /** Documented as a STRING of epoch milliseconds - never pass to new Date() directly. */
  timestamp?: unknown;
  selfGenerated?: boolean;
  issue: { id: string; key: string };
  changelog?: { items: { field: string; fromString?: string | null; toString?: string | null }[] };
  comment?: { id: unknown; body?: string };
  atlassianId?: string;
}

export interface JiraVersionEventPayload {
  eventType: string;
  selfGenerated?: boolean;
  version: { id: unknown; name?: string; releaseDate?: string | null };
  atlassianId?: string;
}

export interface ConfluencePageEventPayload {
  eventType: string;
  selfGenerated?: boolean;
  /** ISO 8601 per docs; still parsed defensively. */
  eventCreatedDate?: unknown;
  /** id is a string per docs, coerced defensively (space.id arrives as a number). */
  content?: { id: unknown; type?: string };
  atlassianId?: string;
}
