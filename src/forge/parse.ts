/**
 * Defensive parsing for untrusted event payloads. Real Forge payloads do not
 * always match their fixtures: Jira's `timestamp` is documented as a STRING
 * of epoch milliseconds (not a number, not ISO), and ids occasionally arrive
 * as numbers. Every payload-sourced value goes through here before use.
 */

const EPOCH_MS_THRESHOLD = 1e11; // below this, a bare number is epoch seconds

function fromEpoch(n: number): Date | null {
  if (!Number.isFinite(n)) return null;
  const ms = Math.abs(n) < EPOCH_MS_THRESHOLD ? n * 1000 : n;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d;
}

function coerceDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') return fromEpoch(value);
  if (typeof value === 'string') {
    const t = value.trim();
    if (!t) return null;
    if (/^-?\d+$/.test(t)) return fromEpoch(Number(t));
    const ms = Date.parse(t);
    return Number.isNaN(ms) ? null : new Date(ms);
  }
  return null;
}

/**
 * Parses any plausible event timestamp (epoch-ms string, epoch number in
 * seconds or ms, ISO string, Date) into an ISO string. Falls back to the
 * current time when the value is missing or unparseable: a drift event with
 * a slightly late timestamp beats a crashed trigger.
 */
export function parseEventTime(value: unknown): string {
  return (coerceDate(value) ?? new Date()).toISOString();
}

/** Coerces a payload id (string or number) to a non-empty string, else null. */
export function asStringId(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}
