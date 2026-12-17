import {
  DEFAULT_HOST_BENEFIT_POLICY,
  evaluateHostBenefit,
  type HostBenefitCandidate,
  type HostBenefitPolicy,
} from './host-benefit-policy.js';

export type HeuristicExperimentPhase = 'offline-replay' | 'shadow' | 'canary';
export type HeuristicExperimentAction = 'continue' | 'advance' | 'promote' | 'rollback' | 'stop';

export interface HeuristicExperimentBudget {
  maxSamples: number;
  maxDurationMs: number;
  maxComputeUnits: number;
  maxTokenUnits: number;
  maxConcurrentExperiments: number;
}

export interface HeuristicExperimentUsage {
  samples: number;
  elapsedMs: number;
  computeUnits: number;
  tokenUnits: number;
  concurrentExperiments: number;
}

export interface HeuristicExperimentObservation {
  telemetryHealthy: boolean;
  guardrailBreached: boolean;
  regressionDetected: boolean;
  improvementScore: number;
  minimumImprovementScore: number;
  minimumSamplesForAdvance: number;
  minimumSamplesForPromotion: number;
}

export interface HeuristicExperimentInput {
  id: string;
  phase: HeuristicExperimentPhase;
  candidate: HostBenefitCandidate;
  hostBenefitPolicy?: HostBenefitPolicy;
  budget: HeuristicExperimentBudget;
  usage: HeuristicExperimentUsage;
  observation: HeuristicExperimentObservation;
}

export interface HeuristicExperimentPlan {
  action: HeuristicExperimentAction;
  nextPhase: HeuristicExperimentPhase | null;
  reason:
    | 'invalid-input'
    | 'host-benefit-rejected'
    | 'host-benefit-shadow-only'
    | 'telemetry-unhealthy'
    | 'guardrail-breached'
    | 'regression-detected'
    | 'budget-exhausted'
    | 'insufficient-evidence'
    | 'candidate-improved'
    | 'continue-within-bounds';
}

/**
 * Pure experiment controller. It recommends a lifecycle transition but never
 * runs an experiment, changes a live heuristic, or performs a deployment.
 * The caller must enforce authorization and execute only through existing
 * runtime/release controls.
 */
export function evaluateHeuristicExperiment(
  input: HeuristicExperimentInput,
  nowMs: number = Date.now(),
): HeuristicExperimentPlan {
  if (!isValidInput(input)) {
    return { action: 'stop', nextPhase: null, reason: 'invalid-input' };
  }

  const { phase, candidate, budget, usage, observation } = input;
  const hostBenefit = evaluateHostBenefit(candidate, input.hostBenefitPolicy ?? DEFAULT_HOST_BENEFIT_POLICY, nowMs);

  if (observation.guardrailBreached) {
    return phase === 'canary'
      ? { action: 'rollback', nextPhase: null, reason: 'guardrail-breached' }
      : { action: 'stop', nextPhase: null, reason: 'guardrail-breached' };
  }

  if (observation.regressionDetected) {
    return phase === 'canary'
      ? { action: 'rollback', nextPhase: null, reason: 'regression-detected' }
      : { action: 'stop', nextPhase: null, reason: 'regression-detected' };
  }

  if (!observation.telemetryHealthy) {
    return phase === 'canary'
      ? { action: 'rollback', nextPhase: null, reason: 'telemetry-unhealthy' }
      : { action: 'stop', nextPhase: null, reason: 'telemetry-unhealthy' };
  }

  if (budgetExhausted(budget, usage)) {
    return phase === 'canary'
      ? { action: 'rollback', nextPhase: null, reason: 'budget-exhausted' }
      : { action: 'stop', nextPhase: null, reason: 'budget-exhausted' };
  }

  if (hostBenefit.decision === 'reject') {
    return phase === 'canary'
      ? { action: 'rollback', nextPhase: null, reason: 'host-benefit-rejected' }
      : { action: 'stop', nextPhase: null, reason: 'host-benefit-rejected' };
  }

  if (hostBenefit.decision === 'shadow-only') {
    return phase === 'canary'
      ? { action: 'rollback', nextPhase: null, reason: 'host-benefit-shadow-only' }
      : { action: 'continue', nextPhase: 'shadow', reason: 'host-benefit-shadow-only' };
  }

  if (observation.improvementScore < observation.minimumImprovementScore) {
    return phase === 'canary'
      ? { action: 'rollback', nextPhase: null, reason: 'insufficient-evidence' }
      : { action: 'continue', nextPhase: phase, reason: 'insufficient-evidence' };
  }

  if (phase === 'offline-replay') {
    return candidate.verification.sampleCount >= observation.minimumSamplesForAdvance
      ? { action: 'advance', nextPhase: 'shadow', reason: 'candidate-improved' }
      : { action: 'continue', nextPhase: phase, reason: 'insufficient-evidence' };
  }

  if (phase === 'shadow') {
    return candidate.verification.sampleCount >= observation.minimumSamplesForAdvance
      ? { action: 'advance', nextPhase: 'canary', reason: 'candidate-improved' }
      : { action: 'continue', nextPhase: phase, reason: 'insufficient-evidence' };
  }

  if (candidate.verification.sampleCount >= observation.minimumSamplesForPromotion) {
    return { action: 'promote', nextPhase: null, reason: 'candidate-improved' };
  }

  return { action: 'continue', nextPhase: 'canary', reason: 'continue-within-bounds' };
}

function budgetExhausted(
  budget: HeuristicExperimentBudget,
  usage: HeuristicExperimentUsage,
): boolean {
  return usage.samples >= budget.maxSamples
    || usage.elapsedMs >= budget.maxDurationMs
    || usage.computeUnits >= budget.maxComputeUnits
    || usage.tokenUnits >= budget.maxTokenUnits
    || usage.concurrentExperiments > budget.maxConcurrentExperiments;
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function isPositiveInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function isValidInput(input: HeuristicExperimentInput): boolean {
  if (input === null || typeof input !== 'object' || typeof input.id !== 'string' || !input.id.trim()) return false;
  if (!['offline-replay', 'shadow', 'canary'].includes(input.phase)) return false;
  if (!input.candidate || input.candidate.id !== input.id) return false;

  const { budget, usage, observation, hostBenefitPolicy } = input;
  if (!budget || !usage || !observation) return false;
  if (hostBenefitPolicy !== undefined
    && (hostBenefitPolicy === null
      || !Number.isFinite(hostBenefitPolicy.minimumEvidenceConfidencePct)
      || hostBenefitPolicy.minimumEvidenceConfidencePct < 0
      || hostBenefitPolicy.minimumEvidenceConfidencePct > 100
      || !Number.isFinite(hostBenefitPolicy.minimumNetBenefitScore)
      || hostBenefitPolicy.minimumNetBenefitScore < 0
      || hostBenefitPolicy.minimumNetBenefitScore > 100)) return false;

  if (!isPositiveInteger(budget.maxSamples)
    || !isPositiveInteger(budget.maxDurationMs)
    || !isPositiveInteger(budget.maxComputeUnits)
    || !isPositiveInteger(budget.maxTokenUnits)
    || !isPositiveInteger(budget.maxConcurrentExperiments)) return false;

  if (!isFiniteNonNegative(usage.samples)
    || !Number.isSafeInteger(usage.samples)
    || !isFiniteNonNegative(usage.elapsedMs)
    || !isFiniteNonNegative(usage.computeUnits)
    || !isFiniteNonNegative(usage.tokenUnits)
    || !isFiniteNonNegative(usage.concurrentExperiments)
    || !Number.isSafeInteger(usage.concurrentExperiments)) return false;

  return typeof observation.telemetryHealthy === 'boolean'
    && candidate.verification !== null
    && typeof candidate.verification === 'object'
    && Number.isSafeInteger(candidate.verification.sampleCount)
    && candidate.verification.sampleCount >= 0
    && candidate.verification.sampleCount <= usage.samples
    && typeof observation.guardrailBreached === 'boolean'
    && typeof observation.regressionDetected === 'boolean'
    && Number.isFinite(observation.improvementScore)
    && observation.improvementScore >= 0
    && observation.improvementScore <= 100
    && Number.isFinite(observation.minimumImprovementScore)
    && observation.minimumImprovementScore >= 0
    && observation.minimumImprovementScore <= 100
    && isPositiveInteger(observation.minimumSamplesForAdvance)
    && isPositiveInteger(observation.minimumSamplesForPromotion)
    && observation.minimumSamplesForPromotion >= observation.minimumSamplesForAdvance
    && observation.minimumSamplesForPromotion <= budget.maxSamples;
}
