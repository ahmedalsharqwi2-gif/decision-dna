/**
 * Explainable risk model. Deterministic; every factor is documented here and
 * in docs/RISK_MODEL.md, and the UI shows the factor-by-factor breakdown.
 * This is not a probability and is never presented as one.
 *
 * risk(D) = round(100 * min(1, sum(weight_i * factor_i)))
 */

export interface RiskInput {
  /** Open confirmed violations for the decision. */
  openConfirmedViolations: number;
  /** Highest criticality among contradicted evidence, if any. */
  worstContradictedEvidenceCriticality?: 'critical' | 'high' | 'medium' | 'low';
  /** Highest importance among affected dependencies, if any. */
  worstAffectedDependencyImportance?: 'blocker' | 'critical' | 'normal';
  /** Severity of the triggering change, 0..1 (mapped per rule). */
  changeSeverity?: number;
  decidedAt?: string;
  reviewDeadline?: string;
  now: string;
}

export const RISK_WEIGHTS = {
  violations: 0.3,
  evidenceCriticality: 0.2,
  dependencyImportance: 0.15,
  changeSeverity: 0.15,
  decisionAge: 0.1,
  reviewDeadline: 0.1,
} as const;

export interface RiskFactorBreakdown {
  name: keyof typeof RISK_WEIGHTS;
  weight: number;
  value: number;
  contribution: number;
  explanation: string;
}

export interface RiskResult {
  score: number;
  band: RiskBand;
  factors: RiskFactorBreakdown[];
}

/**
 * Risk bands over the 0-100 aggregate score. A band describes the whole
 * decision's exposure; it is deliberately distinct from a signal's SEVERITY
 * (a single critical signal moves the score only partly, so "critical
 * severity" and a moderate numeric score can coexist - see docs/RISK_MODEL.md).
 */
export type RiskBand = 'low' | 'moderate' | 'high' | 'critical';

export function riskBand(score: number): RiskBand {
  if (score >= 75) return 'critical';
  if (score >= 50) return 'high';
  if (score >= 25) return 'moderate';
  return 'low';
}

const EVIDENCE_CRITICALITY_VALUE = { critical: 1, high: 0.7, medium: 0.4, low: 0.2 } as const;
const DEPENDENCY_IMPORTANCE_VALUE = { blocker: 1, critical: 0.7, normal: 0.3 } as const;

export function computeRisk(input: RiskInput): RiskResult {
  const fViolations = Math.min(1, input.openConfirmedViolations / 3);
  const fEvidence = input.worstContradictedEvidenceCriticality
    ? EVIDENCE_CRITICALITY_VALUE[input.worstContradictedEvidenceCriticality]
    : 0;
  const fDependency = input.worstAffectedDependencyImportance
    ? DEPENDENCY_IMPORTANCE_VALUE[input.worstAffectedDependencyImportance]
    : 0;
  const fChange = Math.min(1, Math.max(0, input.changeSeverity ?? 0));

  const ageDays = input.decidedAt ? (Date.parse(input.now) - Date.parse(input.decidedAt)) / 86_400_000 : 0;
  const fAge = input.decidedAt ? Math.min(1, Math.max(0, ageDays) / 90) : 0;

  let fDeadline = 0;
  let deadlineExplanation = 'no review deadline set';
  if (input.reviewDeadline) {
    const daysUntil = (Date.parse(input.reviewDeadline) - Date.parse(input.now)) / 86_400_000;
    if (daysUntil < 0) {
      fDeadline = 1;
      deadlineExplanation = `review overdue by ${Math.ceil(-daysUntil)} day(s)`;
    } else if (daysUntil <= 3) {
      fDeadline = 0.7;
      deadlineExplanation = `review due within 3 days`;
    } else if (daysUntil <= 7) {
      fDeadline = 0.4;
      deadlineExplanation = `review due within 7 days`;
    } else {
      deadlineExplanation = `review due in ${Math.floor(daysUntil)} days`;
    }
  }

  const factors: RiskFactorBreakdown[] = [
    {
      name: 'violations',
      weight: RISK_WEIGHTS.violations,
      value: fViolations,
      contribution: RISK_WEIGHTS.violations * fViolations,
      explanation: `${input.openConfirmedViolations} open confirmed violation(s), saturates at 3`,
    },
    {
      name: 'evidenceCriticality',
      weight: RISK_WEIGHTS.evidenceCriticality,
      value: fEvidence,
      contribution: RISK_WEIGHTS.evidenceCriticality * fEvidence,
      explanation: input.worstContradictedEvidenceCriticality
        ? `worst contradicted evidence is ${input.worstContradictedEvidenceCriticality}`
        : 'no contradicted evidence',
    },
    {
      name: 'dependencyImportance',
      weight: RISK_WEIGHTS.dependencyImportance,
      value: fDependency,
      contribution: RISK_WEIGHTS.dependencyImportance * fDependency,
      explanation: input.worstAffectedDependencyImportance
        ? `worst affected dependency is ${input.worstAffectedDependencyImportance}`
        : 'no affected dependencies',
    },
    {
      name: 'changeSeverity',
      weight: RISK_WEIGHTS.changeSeverity,
      value: fChange,
      contribution: RISK_WEIGHTS.changeSeverity * fChange,
      explanation: `triggering change severity ${fChange}`,
    },
    {
      name: 'decisionAge',
      weight: RISK_WEIGHTS.decisionAge,
      value: fAge,
      contribution: RISK_WEIGHTS.decisionAge * fAge,
      explanation: input.decidedAt ? `decision is ${Math.floor(Math.max(0, ageDays))} days old, saturates at 90` : 'decision date unknown',
    },
    {
      name: 'reviewDeadline',
      weight: RISK_WEIGHTS.reviewDeadline,
      value: fDeadline,
      contribution: RISK_WEIGHTS.reviewDeadline * fDeadline,
      explanation: deadlineExplanation,
    },
  ];

  const total = factors.reduce((acc, f) => acc + f.contribution, 0);
  const score = Math.round(100 * Math.min(1, total));
  return { score, band: riskBand(score), factors };
}
