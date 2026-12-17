import { describe, expect, it } from 'vitest';
import {
  verifyAdaptationOutcome,
  type AdaptationVerificationEvidence,
} from './adaptation-verification.js';

describe('verifyAdaptationOutcome', () => {
  const nowMs = Date.now();
  const evidence: AdaptationVerificationEvidence = {
    baselineValue: 100,
    candidateValue: 120,
    metricDirection: 'higher-is-better',
    observedAtMs: nowMs - 1_000,
    sampleCount: 20,
    verifier: 'independent-measurement',
    guardrailsPassed: true,
  };

  it('accepts an independently verified improvement with enough fresh samples', () => {
    expect(verifyAdaptationOutcome(evidence, nowMs)).toEqual({
      status: 'verified-improvement',
      rollbackRecommended: false,
      reasons: ['independently-verified-improvement'],
    });
  });

  it('recommends rollback for a verified regression or guardrail breach', () => {
    expect(verifyAdaptationOutcome({ ...evidence, candidateValue: 80 }, nowMs)).toMatchObject({
      status: 'verified-regression',
      rollbackRecommended: true,
    });
    expect(verifyAdaptationOutcome({ ...evidence, guardrailsPassed: false }, nowMs)).toMatchObject({
      status: 'verified-regression',
      rollbackRecommended: true,
      reasons: ['guardrail-breach'],
    });
    expect(verifyAdaptationOutcome({
      ...evidence,
      guardrailsPassed: false,
      verifier: 'model-self-critique',
      sampleCount: 0,
    }, nowMs)).toMatchObject({
      status: 'verified-regression',
      rollbackRecommended: true,
      reasons: ['guardrail-breach'],
    });
  });

  it('does not treat model self-critique as independent proof', () => {
    expect(verifyAdaptationOutcome({ ...evidence, verifier: 'model-self-critique' }, nowMs)).toMatchObject({
      status: 'inconclusive',
      rollbackRecommended: false,
      reasons: ['independent-verification-required'],
    });
  });

  it('keeps insufficient samples and unchanged metrics inconclusive', () => {
    expect(verifyAdaptationOutcome({ ...evidence, sampleCount: 2 }, nowMs).reasons).toContain('insufficient-samples');
    expect(verifyAdaptationOutcome({ ...evidence, candidateValue: 100 }, nowMs).reasons).toContain('no-measurable-improvement');
  });

  it('rejects stale, future-dated, and malformed evidence', () => {
    expect(verifyAdaptationOutcome({ ...evidence, observedAtMs: 1 }, nowMs).reasons).toContain('evidence-is-stale');
    expect(verifyAdaptationOutcome({ ...evidence, observedAtMs: nowMs + 1_000 }, nowMs).reasons).toContain('evidence-clock-skew');
    expect(verifyAdaptationOutcome(null as unknown as AdaptationVerificationEvidence, nowMs).status).toBe('invalid-evidence');
  });

  it('supports lower-is-better metrics', () => {
    expect(verifyAdaptationOutcome({
      ...evidence,
      metricDirection: 'lower-is-better',
      baselineValue: 100,
      candidateValue: 80,
    }, nowMs).status).toBe('verified-improvement');
  });
});
