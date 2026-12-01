import type { DecisionRecord, DriftConfig, EvidenceRecord } from '../domain/types';
import type { DriftEvent } from './events';
import { ALL_RULES, type Finding } from './rules';

/**
 * The drift engine: runs the deterministic rule set and keeps the two output
 * classes separate. Confirmed violations and potential-review items are
 * never merged; callers persist them into separate queues.
 */
export interface EngineResult {
  confirmed: Finding[];
  potential: Finding[];
}

export function evaluate(
  decisionId: string,
  decision: DecisionRecord,
  evidence: EvidenceRecord[],
  event: DriftEvent,
  config: DriftConfig,
  now: string,
): EngineResult {
  const ctx = { decisionId, decision, evidence, event, config, now };
  const findings = ALL_RULES.flatMap((rule) => rule(ctx));
  return {
    confirmed: findings.filter((f) => f.kind === 'confirmed'),
    potential: findings.filter((f) => f.kind === 'potential'),
  };
}
