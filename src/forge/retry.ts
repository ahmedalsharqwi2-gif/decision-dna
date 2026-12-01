/**
 * Rate-limit-aware retry for Atlassian REST calls.
 * Retries on HTTP 429 and 5xx with exponential backoff; the sleep function is
 * injected so unit tests run without timers.
 */
export interface RetryOptions {
  retries?: number;
  baseMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function statusOf(err: unknown): number | null {
  if (err !== null && typeof err === 'object') {
    const e = err as Record<string, unknown>;
    if (typeof e.status === 'number') return e.status;
    if (typeof e.statusCode === 'number') return e.statusCode;
  }
  return null;
}

export function isRetryable(err: unknown): boolean {
  const s = statusOf(err);
  return s === 429 || (s !== null && s >= 500 && s < 600);
}

export async function withBackoff<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const retries = opts.retries ?? 3;
  const baseMs = opts.baseMs ?? 1000;
  const sleep = opts.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !isRetryable(err)) throw err;
      await sleep(baseMs * 2 ** attempt);
      attempt += 1;
    }
  }
}
