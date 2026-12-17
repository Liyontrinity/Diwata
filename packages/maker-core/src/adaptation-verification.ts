export type AdaptationVerifier =
  | 'deterministic-test'
  | 'independent-measurement'
  | 'provider-acknowledgement'
  | 'user-feedback'
  | 'model-self-critique'
  | 'none';

export type AdaptationMetricDirection = 'higher-is-better' | 'lower-is-better';

export interface AdaptationVerificationEvidence {
  baselineValue: number;
  candidateValue: number;
  metricDirection: AdaptationMetricDirection;
  observedAtMs: number;
  sampleCount: number;
  verifier: AdaptationVerifier;
  guardrailsPassed: boolean;
}

export interface AdaptationVerificationPolicy {
  maxEvidenceAgeMs: number;
  minimumSampleCount: number;
}

export const DEFAULT_ADAPTATION_VERIFICATION_POLICY: Readonly<AdaptationVerificationPolicy> = Object.freeze({
  maxEvidenceAgeMs: 30_000,
  minimumSampleCount: 10,
});

export interface AdaptationVerificationResult {
  status: 'verified-improvement' | 'verified-regression' | 'inconclusive' | 'invalid-evidence';
  rollbackRecommended: boolean;
  reasons: string[];
}

const INDEPENDENT_VERIFIERS: ReadonlySet<AdaptationVerifier> = new Set([
  'deterministic-test',
  'independent-measurement',
  'provider-acknowledgement',
  'user-feedback',
]);

function isFiniteNumber(value: number): boolean {
  return Number.isFinite(value);
}

/**
 * Verifies an adaptation using evidence external to the model that proposed it.
 * Model self-critique is deliberately insufficient to establish correctness.
 * This function classifies outcomes; it does not apply or roll back changes.
 */
export function verifyAdaptationOutcome(
  evidence: AdaptationVerificationEvidence,
  nowMs: number = Date.now(),
  policy: AdaptationVerificationPolicy = DEFAULT_ADAPTATION_VERIFICATION_POLICY,
): AdaptationVerificationResult {
  if (
    evidence === null
    || typeof evidence !== 'object'
    || !isFiniteNumber(evidence.baselineValue)
    || !isFiniteNumber(evidence.candidateValue)
    || !isFiniteNumber(evidence.observedAtMs)
    || !Number.isSafeInteger(evidence.sampleCount)
    || evidence.sampleCount < 0
    || !['higher-is-better', 'lower-is-better'].includes(evidence.metricDirection)
    || !['deterministic-test', 'independent-measurement', 'provider-acknowledgement', 'user-feedback', 'model-self-critique', 'none'].includes(evidence.verifier)
    || typeof evidence.guardrailsPassed !== 'boolean'
  ) {
    return { status: 'invalid-evidence', rollbackRecommended: false, reasons: ['malformed-evidence'] };
  }

  if (!Number.isFinite(nowMs) || nowMs < 0
    || policy === null || typeof policy !== 'object'
    || !Number.isSafeInteger(policy.maxEvidenceAgeMs) || policy.maxEvidenceAgeMs <= 0
    || !Number.isSafeInteger(policy.minimumSampleCount) || policy.minimumSampleCount < 1) {
    return { status: 'invalid-evidence', rollbackRecommended: false, reasons: ['invalid-verification-policy-or-clock'] };
  }

  if (evidence.observedAtMs > nowMs) {
    return { status: 'invalid-evidence', rollbackRecommended: false, reasons: ['evidence-clock-skew'] };
  }
  if (nowMs - evidence.observedAtMs > policy.maxEvidenceAgeMs) {
    return { status: 'invalid-evidence', rollbackRecommended: false, reasons: ['evidence-is-stale'] };
  }
  if (!evidence.guardrailsPassed) {
    return { status: 'verified-regression', rollbackRecommended: true, reasons: ['guardrail-breach'] };
  }
  if (!INDEPENDENT_VERIFIERS.has(evidence.verifier)) {
    return { status: 'inconclusive', rollbackRecommended: false, reasons: ['independent-verification-required'] };
  }
  if (evidence.sampleCount < policy.minimumSampleCount) {
    return { status: 'inconclusive', rollbackRecommended: false, reasons: ['insufficient-samples'] };
  }

  const improved = evidence.metricDirection === 'higher-is-better'
    ? evidence.candidateValue > evidence.baselineValue
    : evidence.candidateValue < evidence.baselineValue;
  if (improved) {
    return { status: 'verified-improvement', rollbackRecommended: false, reasons: ['independently-verified-improvement'] };
  }

  const regressed = evidence.metricDirection === 'higher-is-better'
    ? evidence.candidateValue < evidence.baselineValue
    : evidence.candidateValue > evidence.baselineValue;
  if (regressed) {
    return { status: 'verified-regression', rollbackRecommended: true, reasons: ['independently-verified-regression'] };
  }

  return { status: 'inconclusive', rollbackRecommended: false, reasons: ['no-measurable-improvement'] };
}
