/**
 * Lightweight, deterministic three-valued evidence evaluation.
 *
 * This is an epistemic guardrail, not a truth oracle or a calibrated probability
 * model. Evidence balance is deliberately not labelled as probability.
 */
export type EpistemicVerdict = 'YES' | 'NO' | 'I_DONT_KNOW';
export type EvidencePolarity = 'supports' | 'contradicts';

export interface ClaimEvidence {
  /** Stable identifier for the evidence source; duplicates count once. */
  sourceId: string;
  polarity: EvidencePolarity;
  /** Source reliability supplied by a separately governed trust policy. */
  reliability: number;
  /** How directly this evidence bears on this exact claim. */
  relevance: number;
  /** Optional provenance for audit and later review. */
  observedAt?: string;
  description?: string;
}

export interface EpistemicPolicy {
  minimumIndependentSources: number;
  decisiveShare: number;
  maximumOpposingShare: number;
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
};

function validUnitInterval(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

export function assessClaim(
  evidence: readonly ClaimEvidence[],
  policy: Partial<EpistemicPolicy> = {},
): EpistemicAssessment {
  const rules = { ...DEFAULT_POLICY, ...policy };
  if (!Number.isInteger(rules.minimumIndependentSources) || rules.minimumIndependentSources < 1
    || !validUnitInterval(rules.decisiveShare) || !validUnitInterval(rules.maximumOpposingShare)
    || rules.decisiveShare <= 0.5 || rules.maximumOpposingShare >= rules.decisiveShare) {
    throw new RangeError('Invalid epistemic policy');
  }

  const unique = new Map<string, ClaimEvidence>();
  for (const item of evidence) {
    if (!item.sourceId.trim() || !validUnitInterval(item.reliability) || !validUnitInterval(item.relevance)) {
      throw new RangeError('Evidence requires a source ID and reliability/relevance in [0, 1]');
    }
    // A source contributes at most once to avoid duplicate-count inflation.
    if (!unique.has(item.sourceId)) unique.set(item.sourceId, item);
  }

  const items = [...unique.values()];
  const support = items.filter(item => item.polarity === 'supports')
    .reduce((sum, item) => sum + item.reliability * item.relevance, 0);
  const opposition = items.filter(item => item.polarity === 'contradicts')
    .reduce((sum, item) => sum + item.reliability * item.relevance, 0);
  const total = support + opposition;
  const supportShare = total > 0 ? support / total : null;
  const opposingShare = total > 0 ? opposition / total : null;
  const reasons: string[] = [];

  if (items.length < rules.minimumIndependentSources) {
    reasons.push('Insufficient independent evidence sources');
  }
  if (total === 0) reasons.push('No usable evidence');
  if (support > 0 && opposition > 0 && supportShare !== null && opposingShare !== null
    && supportShare >= rules.maximumOpposingShare && opposingShare >= rules.maximumOpposingShare) {
    reasons.push('Materially conflicting evidence');
  }

  const enoughSources = items.length >= rules.minimumIndependentSources;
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

  return {
    verdict,
    supportShare,
    opposingShare,
    independentSourceCount: items.length,
    reasons,
  };
}
