import type { Assumption } from '../domain/types';

/**
 * Input parsing for the "Register as decision" capture path (pure).
 * Validation mirrors the storage rules: no empty strings anywhere.
 */

export interface RegisterInput {
  title: string;
  assumptions: Assumption[];
  reviewDeadline?: string;
}

export function parseRegisterInput(payload: {
  title?: unknown;
  assumptions?: unknown;
  reviewDeadline?: unknown;
}): RegisterInput {
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  if (!title) throw new Error('A decision title is required');

  let rawAssumptions: string[] = [];
  if (Array.isArray(payload.assumptions)) {
    rawAssumptions = payload.assumptions.map((a) => String(a));
  } else if (typeof payload.assumptions === 'string') {
    rawAssumptions = payload.assumptions.split('\n');
  }
  const assumptions: Assumption[] = rawAssumptions
    .map((a) => a.trim())
    .filter((a) => a.length > 0)
    .map((statement, i) => ({ id: `a-${i + 1}`, statement, status: 'valid' as const }));

  const out: RegisterInput = { title, assumptions };
  if (typeof payload.reviewDeadline === 'string' && payload.reviewDeadline.trim().length > 0) {
    const deadline = payload.reviewDeadline.trim();
    if (Number.isNaN(Date.parse(deadline))) {
      throw new Error(`Review deadline is not a parseable date: ${deadline}`);
    }
    out.reviewDeadline = deadline;
  }
  return out;
}
