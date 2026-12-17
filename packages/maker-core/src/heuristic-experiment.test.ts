import { describe, expect, it } from 'vitest';
import { evaluateHeuristicExperiment, type HeuristicExperimentInput } from './heuristic-experiment.js';

describe('evaluateHeuristicExperiment', () => {
  const candidate = {
    id: 'context-packing-v2',
    scope: 'internal-heuristic',
    risk: 'low',
    reversible: true,
    expectedBenefitScore: 80,
    expectedHostBurdenScore: 5,
    expectedResourceCostScore: 5,
    evidenceConfidencePct: 95,
    verification: {
      baselineValue: 100,
      candidateValue: 120,
      metricDirection: 'higher-is-better',
      observedAtMs: Date.now() - 1_000,
      sampleCount: 20,
      verifier: 'independent-measurement',
      guardrailsPassed: true,
    },
    changesProtectedBoundary: false,
    highImpactAction: false,
    requiresUserAuthorization: false,
    userAuthorized: false,
  } as const;

  const base: HeuristicExperimentInput = {
    id: 'context-packing-v2',
    phase: 'offline-replay',
    candidate,
    budget: {
      maxSamples: 100,
      maxDurationMs: 60_000,
      maxComputeUnits: 1_000,
      maxTokenUnits: 10_000,
      maxConcurrentExperiments: 1,
    },
    usage: { samples: 20, elapsedMs: 1_000, computeUnits: 50, tokenUnits: 500, concurrentExperiments: 1 },
    observation: {
      telemetryHealthy: true,
      guardrailBreached: false,
      regressionDetected: false,
      improvementScore: 8,
      minimumImprovementScore: 2,
      minimumSamplesForAdvance: 10,
      minimumSamplesForPromotion: 30,
    },
  };

  it('advances from offline replay to shadow only after sufficient verified improvement', () => {
    expect(evaluateHeuristicExperiment(base)).toEqual({
      action: 'advance', nextPhase: 'shadow', reason: 'candidate-improved',
    });
  });

  it('advances from shadow to canary only after sufficient verified improvement', () => {
    expect(evaluateHeuristicExperiment({ ...base, phase: 'shadow' })).toEqual({
      action: 'advance', nextPhase: 'canary', reason: 'candidate-improved',
    });
  });

  it('does not promote a canary before its minimum sample count', () => {
    expect(evaluateHeuristicExperiment({ ...base, phase: 'canary' })).toEqual({
      action: 'continue', nextPhase: 'canary', reason: 'continue-within-bounds',
    });
  });

  it('promotes only after enough samples and independent verification', () => {
    expect(evaluateHeuristicExperiment({
      ...base,
      phase: 'canary',
      usage: { ...base.usage, samples: 30 },
      candidate: {
        ...candidate,
        verification: { ...candidate.verification, sampleCount: 30, minimumSampleCount: 30 },
      },
    }).action).toBe('promote');

    expect(evaluateHeuristicExperiment({
      ...base,
      phase: 'canary',
      usage: { ...base.usage, samples: 30 },
      candidate: {
        ...candidate,
        verification: { ...candidate.verification, verifier: 'model-self-critique' },
      },
    }).action).toBe('rollback');
  });

  it('stops or rolls back on guardrail breach, regression, or unhealthy telemetry', () => {
    expect(evaluateHeuristicExperiment({
      ...base, observation: { ...base.observation, guardrailBreached: true },
    }).action).toBe('stop');

    expect(evaluateHeuristicExperiment({
      ...base, phase: 'canary',
      observation: { ...base.observation, regressionDetected: true },
    }).action).toBe('rollback');

    expect(evaluateHeuristicExperiment({
      ...base, phase: 'canary',
      observation: { ...base.observation, telemetryHealthy: false },
    }).action).toBe('rollback');
  });

  it('stops or rolls back when any experiment budget is exhausted', () => {
    expect(evaluateHeuristicExperiment({
      ...base, usage: { ...base.usage, tokenUnits: 10_000 },
    }).reason).toBe('budget-exhausted');

    expect(evaluateHeuristicExperiment({
      ...base, phase: 'canary', usage: { ...base.usage, elapsedMs: 60_000 },
    }).action).toBe('rollback');
  });

  it('never starts a canary for rejected or shadow-only host-benefit candidates', () => {
    expect(evaluateHeuristicExperiment({
      ...base, candidate: { ...candidate, scope: 'security-control' },
    }).action).toBe('stop');

    expect(evaluateHeuristicExperiment({
      ...base, candidate: { ...candidate, evidenceConfidencePct: 70 },
      phase: 'shadow',
    })).toMatchObject({ action: 'continue', nextPhase: 'shadow' });

    expect(evaluateHeuristicExperiment({
      ...base, candidate: { ...candidate, evidenceConfidencePct: 70 },
      phase: 'canary',
    }).action).toBe('rollback');
  });

  it('fails closed for malformed inputs', () => {
    expect(evaluateHeuristicExperiment(null as unknown as HeuristicExperimentInput)).toEqual({
      action: 'stop', nextPhase: null, reason: 'invalid-input',
    });
    expect(evaluateHeuristicExperiment({
      ...base, budget: { ...base.budget, maxSamples: 0 },
    }).reason).toBe('invalid-input');
    expect(evaluateHeuristicExperiment({
      ...base, id: 'different-id',
    }).reason).toBe('invalid-input');
  });



  it('uses independently verified sample counts rather than raw usage counters for phase advancement', () => {
    const sparseEvidence = {
      ...candidate.verification,
      sampleCount: 5,
      minimumSampleCount: 5,
    };
    expect(evaluateHeuristicExperiment({
      ...base,
      candidate: { ...candidate, verification: sparseEvidence },
    })).toEqual({ action: 'continue', nextPhase: 'offline-replay', reason: 'insufficient-evidence' });

    expect(evaluateHeuristicExperiment({
      ...base,
      phase: 'canary',
      usage: { ...base.usage, samples: 30 },
      candidate: { ...candidate, verification: sparseEvidence },
    })).toEqual({ action: 'continue', nextPhase: 'canary', reason: 'continue-within-bounds' });
  });

  it('does not accept model self-critique as independent evidence for canary promotion', () => {
    const plan = evaluateHeuristicExperiment({
      ...base,
      phase: 'canary',
      usage: { ...base.usage, samples: 30 },
      candidate: { ...candidate, verification: { ...candidate.verification, verifier: 'model-self-critique' } },
    });
    expect(plan).toEqual({ action: 'rollback', nextPhase: null, reason: 'host-benefit-shadow-only' });
  });

  it('keeps stale verification evidence shadow-only and rejects sample-count inconsistencies', () => {
    expect(evaluateHeuristicExperiment({
      ...base,
      candidate: { ...candidate, verification: { ...candidate.verification, observedAtMs: 1 } },
    })).toEqual({ action: 'continue', nextPhase: 'shadow', reason: 'host-benefit-shadow-only' });

    expect(evaluateHeuristicExperiment({
      ...base,
      usage: { ...base.usage, samples: 10 },
    }).reason).toBe('invalid-input');
  });

  it('validates score ranges and ordered sample thresholds', () => {
    expect(evaluateHeuristicExperiment({
      ...base,
      observation: { ...base.observation, improvementScore: 101 },
    }).reason).toBe('invalid-input');
    expect(evaluateHeuristicExperiment({
      ...base,
      observation: { ...base.observation, minimumSamplesForPromotion: 5 },
    }).reason).toBe('invalid-input');
    expect(evaluateHeuristicExperiment({
      ...base,
      observation: { ...base.observation, minimumSamplesForPromotion: 101 },
    }).reason).toBe('invalid-input');
  });

  it('does not mutate caller-owned input', () => {
    const frozen = Object.freeze({
      ...base,
      budget: Object.freeze({ ...base.budget }),
      usage: Object.freeze({ ...base.usage }),
      observation: Object.freeze({ ...base.observation }),
      candidate: Object.freeze({ ...base.candidate }),
    });
    expect(() => evaluateHeuristicExperiment(frozen)).not.toThrow();
    expect(frozen.phase).toBe('offline-replay');
  });
});
