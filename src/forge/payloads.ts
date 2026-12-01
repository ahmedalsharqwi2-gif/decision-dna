/**
 * Minimal typings for Atlassian event payloads, matching the verified Forge
 * event references (developer.atlassian.com/platform/forge/events-reference).
 * Only fields the handlers actually read are declared.
 */

export interface JiraIssueEventPayload {
  eventType: string;
  timestamp?: number;
  selfGenerated?: boolean;
  issue: { id: string; key: string };
  changelog?: { items: { field: string; fromString?: string | null; toString?: string | null }[] };
  comment?: { id: string; body?: string };
  atlassianId?: string;
}

export interface JiraVersionEventPayload {
  eventType: string;
  selfGenerated?: boolean;
  version: { id: string; name?: string; releaseDate?: string | null };
  atlassianId?: string;
}

export interface ConfluencePageEventPayload {
  eventType: string;
  selfGenerated?: boolean;
  eventCreatedDate?: string;
  content?: { id: string; type?: string };
  atlassianId?: string;
}
