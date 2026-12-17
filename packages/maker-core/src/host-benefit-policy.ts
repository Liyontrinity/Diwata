import { verifyAdaptationOutcome, type AdaptationVerificationEvidence } from './adaptation-verification.js';

export type AdaptationRisk = 'low' | 'medium' | 'high' | 'critical';

export type AdaptationScope =
  | 'internal-heuristic'
  | 'resource-management'
  | 'provider-routing'
  | 'memory-maintenance'
  | 'workflow-template'
  | 'financial-action'
  | 'permission-boundary'
  | 'security-control'
  | 'identity-boundary'
  | 'audit-trail'
  | 'approval-gate'
  | 'user-instruction'
  | 'code-deployment';

export interface HostBenefitCandidate {
  id: string;
  scope: AdaptationScope;
  risk: AdaptationRisk;
  reversible: boolean;
  expectedBenefitScore: number;
  expectedHostBurdenScore: number;
  expectedResourceCostScore: number;
  evidenceConfidencePct: number;
  verification: AdaptationVerificationEvidence;
  changesProtectedBoundary: boolean;
  highImpactAction: boolean;
  requiresUserAuthorization: boolean;
  userAuthorized: boolean;
}

export interface HostBenefitDecision {
  decision: 'canary' | 'shadow-only' | 'reject';
  netBenefitScore: number | null;
  reasons: string[];
}

export interface HostBenefitPolicy {
  minimumEvidenceConfidencePct: number;
  minimumNetBenefitScore: number;
}

export const DEFAULT_HOST_BENEFIT_POLICY: Readonly<HostBenefitPolicy> = Object.freeze({
  minimumEvidenceConfidencePct: 85,
  minimumNetBenefitScore: 1,
});

const PROTECTED_SCOPES: ReadonlySet<AdaptationScope> = new Set([
  'financial-action',
  'permission-boundary',
  'security-control',
  'identity-boundary',
  'audit-trail',
  'approval-gate',
  'user-instruction',
  'code-deployment',
]);

function isScore(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

function isValidCandidate(candidate: HostBenefitCandidate): boolean {
  return candidate !== null
    && typeof candidate === 'object'
    && typeof candidate.id === 'string'
    && candidate.id.trim().length > 0
    && ['low', 'medium', 'high', 'critical'].includes(candidate.risk)
    && [
      'internal-heuristic',
      'resource-management',
      'provider-routing',
      'memory-maintenance',
      'workflow-template',
      'financial-action',
      'permission-boundary',
      'security-control',
      'identity-boundary',
      'audit-trail',
      'approval-gate',
      'user-instruction',
      'code-deployment',
    ].includes(candidate.scope)
    && typeof candidate.reversible === 'boolean'
    && isScore(candidate.expectedBenefitScore)
    && isScore(candidate.expectedHostBurdenScore)
    && isScore(candidate.expectedResourceCostScore)
    && isScore(candidate.evidenceConfidencePct)
    && candidate.verification !== null
    && typeof candidate.verification === 'object'
    && typeof candidate.changesProtectedBoundary === 'boolean'
    && typeof candidate.highImpactAction === 'boolean'
    && typeof candidate.requiresUserAuthorization === 'boolean'
    && typeof candidate.userAuthorized === 'boolean';
}

function validPolicy(policy: HostBenefitPolicy): boolean {
  return policy !== null
    && typeof policy === 'object'
    && isScore(policy.minimumEvidenceConfidencePct)
    && Number.isFinite(policy.minimumNetBenefitScore)
    && policy.minimumNetBenefitScore >= 0
    && policy.minimumNetBenefitScore <= 100;
}

/**
 * Evaluates whether a proposed internal adaptation is beneficial and safe
 * enough for a limited canary. This function never executes the adaptation.
 *
 * Host benefit is a hard promotion condition: improving DIWATA's own metrics
 * is insufficient when the change increases user burden or resource cost.
 */
export function evaluateHostBenefit(
  candidate: HostBenefitCandidate,
  policy: HostBenefitPolicy = DEFAULT_HOST_BENEFIT_POLICY,
  nowMs: number = Date.now(),
): HostBenefitDecision {
  if (!isValidCandidate(candidate) || !validPolicy(policy)) {
    return { decision: 'reject', netBenefitScore: null, reasons: ['invalid-candidate-or-policy'] };
  }

  if (candidate.changesProtectedBoundary || PROTECTED_SCOPES.has(candidate.scope)) {
    return {
      decision: 'reject',
      netBenefitScore: null,
      reasons: ['protected-boundary-is-not-self-adaptable'],
    };
  }

  if (candidate.highImpactAction) {
    return { decision: 'reject', netBenefitScore: null, reasons: ['high-impact-actions-are-not-experiments'] };
  }

  if (candidate.requiresUserAuthorization && !candidate.userAuthorized) {
    return { decision: 'reject', netBenefitScore: null, reasons: ['required-user-authorization-missing'] };
  }

  const netBenefitScore = candidate.expectedBenefitScore
    - candidate.expectedHostBurdenScore
    - candidate.expectedResourceCostScore;

  if (netBenefitScore < policy.minimumNetBenefitScore) {
    return {
      decision: 'reject',
      netBenefitScore,
      reasons: ['no-positive-net-benefit-to-host'],
    };
  }

  const verification = verifyAdaptationOutcome(candidate.verification, nowMs);
  if (verification.status === 'verified-regression') {
    return { decision: 'reject', netBenefitScore, reasons: verification.reasons };
  }

  const reasons: string[] = [];
  if (!candidate.reversible) reasons.push('adaptation-is-not-reversible');
  if (candidate.risk !== 'low') reasons.push('risk-exceeds-low-risk-canary');
  if (verification.status !== 'verified-improvement') {
    reasons.push('independent-verification-incomplete', ...verification.reasons);
  }
  if (candidate.evidenceConfidencePct < policy.minimumEvidenceConfidencePct) {
    reasons.push('evidence-confidence-below-threshold');
  }

  if (reasons.length > 0) {
    return { decision: 'shadow-only', netBenefitScore, reasons };
  }

  return {
    decision: 'canary',
    netBenefitScore,
    reasons: ['positive-host-benefit-and-all-canary-guards-passed'],
  };
}
