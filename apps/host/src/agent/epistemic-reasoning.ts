/**
 * Lightweight, deterministic three-valued evidence evaluation.
 *
 * This is an epistemic guardrail, not a truth oracle or a calibrated probability
 * model. Evidence balance is deliberately not labelled as probability.
 */
export type EpistemicVerdict = 'YES' | 'NO' | 'I_DONT_KNOW';
export type EvidencePolarity = 'supports' | 'contradicts';

export interface ClaimEvidence {
  /** Stable identifier for the evidence source; repeated observations are grouped. */
  sourceId: string;
  polarity: EvidencePolarity;
  /** Source reliability supplied by a separately governed trust policy. */
  reliability: number;
  /** How directly this evidence bears on this exact claim. */
  relevance: number;
  observedAt?: string;
  description?: string;
}

export interface EpistemicPolicy {
  minimumIndependentSources: number;
  decisiveShare: number;
  maximumOpposingShare: number;
  minimumEvidenceStrength: number;
}

export interface EpistemicAssessment {
  verdict: EpistemicVerdict;
  /** Evidence-balance ratio, not a calibrated probability. */
  supportShare: number | null;
  opposingShare: number | null;
  independentSourceCount: number;
  reasons: string[];
}

const DEFAULT_POLICY: EpistemicPolicy = {
  minimumIndependentSources: 1,
  decisiveShare: 0.75,
  maximumOpposingShare: 0.2,
  minimumEvidenceStrength: 0.5,
};

function validUnitInterval(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assessClaim(
  evidence: readonly ClaimEvidence[],
  policy: Partial<EpistemicPolicy> = {},
): EpistemicAssessment {
  const rules = { ...DEFAULT_POLICY, ...policy };
  if (!Number.isInteger(rules.minimumIndependentSources) || rules.minimumIndependentSources < 1
    || !validUnitInterval(rules.decisiveShare) || !validUnitInterval(rules.maximumOpposingShare)
    || !Number.isFinite(rules.minimumEvidenceStrength) || rules.minimumEvidenceStrength <= 0
    || rules.decisiveShare <= 0.5 || rules.maximumOpposingShare >= rules.decisiveShare) {
    throw new RangeError('Invalid epistemic policy');
  }

  if (!Array.isArray(evidence)) {
    throw new TypeError('Evidence must be an array');
  }

  const sources = new Map<string, { support: number; opposition: number }>();
  for (const item of evidence) {
    if (!isRecord(item)) {
      throw new RangeError('Each evidence item must be an object');
    }
    if (typeof item.sourceId !== 'string' || item.sourceId.trim().length === 0
      || (item.polarity !== 'supports' && item.polarity !== 'contradicts')
      || typeof item.reliability !== 'number' || !validUnitInterval(item.reliability)
      || typeof item.relevance !== 'number' || !validUnitInterval(item.relevance)) {
      throw new RangeError('Evidence requires a source ID, valid polarity, and reliability/relevance in [0, 1]');
    }

    // Normalize identifiers so whitespace cannot accidentally manufacture
    // additional independent sources.
    const sourceId = item.sourceId.trim();
    const contribution = item.reliability * item.relevance;
    const current = sources.get(sourceId) ?? { support: 0, opposition: 0 };
    if (item.polarity === 'supports') current.support = Math.min(1, current.support + contribution);
    else current.opposition = Math.min(1, current.opposition + contribution);
    sources.set(sourceId, current);
  }

  const independentSourceCount = sources.size;
  const support = [...sources.values()].reduce((sum, source) => sum + source.support, 0);
  const opposition = [...sources.values()].reduce((sum, source) => sum + source.opposition, 0);
  const total = support + opposition;
  const supportShare = total > 0 ? support / total : null;
  const opposingShare = total > 0 ? opposition / total : null;
  const reasons: string[] = [];

  if (independentSourceCount < rules.minimumIndependentSources) {
    reasons.push('Insufficient independent evidence sources');
  }
  if (total === 0) reasons.push('No usable evidence');
  if (support > 0 && opposition > 0 && supportShare !== null && opposingShare !== null
    && supportShare >= rules.maximumOpposingShare && opposingShare >= rules.maximumOpposingShare) {
    reasons.push('Materially conflicting evidence');
  }

  const enoughSources = independentSourceCount >= rules.minimumIndependentSources
    && total >= rules.minimumEvidenceStrength;
  if (total > 0 && total < rules.minimumEvidenceStrength) {
    reasons.push('Total evidence strength is below the minimum');
  }
  const verdict: EpistemicVerdict = enoughSources && supportShare !== null
    && supportShare >= rules.decisiveShare && (opposingShare ?? 1) <= rules.maximumOpposingShare
    ? 'YES'
    : enoughSources && opposingShare !== null
      && opposingShare >= rules.decisiveShare && (supportShare ?? 1) <= rules.maximumOpposingShare
      ? 'NO'
      : 'I_DONT_KNOW';

  if (verdict === 'I_DONT_KNOW' && reasons.length === 0) {
    reasons.push('Evidence does not meet the decision threshold');
  }

  return { verdict, supportShare, opposingShare, independentSourceCount, reasons };
}
