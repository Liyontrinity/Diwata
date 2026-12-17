import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOST_BENEFIT_POLICY,
  evaluateHostBenefit,
  type HostBenefitCandidate,
} from './host-benefit-policy.js';

describe('evaluateHostBenefit', () => {
  const safeCandidate: HostBenefitCandidate = {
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
  };

  it('allows a canary only when the adaptation has verified positive net host benefit', () => {
    expect(evaluateHostBenefit(safeCandidate)).toEqual({
      decision: 'canary',
      netBenefitScore: 70,
      reasons: ['positive-host-benefit-and-all-canary-guards-passed'],
    });
  });

  it('rejects an adaptation that benefits DIWATA but imposes greater cost or burden on the host', () => {
    const result = evaluateHostBenefit({
      ...safeCandidate,
      expectedBenefitScore: 60,
      expectedHostBurdenScore: 35,
      expectedResourceCostScore: 30,
    });
    expect(result.decision).toBe('reject');
    expect(result.reasons).toContain('no-positive-net-benefit-to-host');
  });

  it('never lets self-adaptation change protected user, security, permission, or financial boundaries', () => {
    for (const scope of [
      'financial-action',
      'permission-boundary',
      'security-control',
      'identity-boundary',
      'audit-trail',
      'approval-gate',
      'user-instruction',
      'code-deployment',
    ] as const) {
      expect(evaluateHostBenefit({ ...safeCandidate, scope }).decision).toBe('reject');
    }
    expect(evaluateHostBenefit({ ...safeCandidate, changesProtectedBoundary: true }).decision).toBe('reject');
  });

  it('rejects high-impact actions even when they appear beneficial', () => {
    expect(evaluateHostBenefit({ ...safeCandidate, highImpactAction: true }).decision).toBe('reject');
  });

  it('requires explicit authorization when the candidate declares it necessary', () => {
    expect(evaluateHostBenefit({
      ...safeCandidate,
      requiresUserAuthorization: true,
      userAuthorized: false,
    }).reasons).toContain('required-user-authorization-missing');
  });

  it('keeps uncertain, unverified, risky, or irreversible candidates in shadow mode', () => {
    expect(evaluateHostBenefit({ ...safeCandidate, evidenceConfidencePct: 70 }).decision).toBe('shadow-only');
    expect(evaluateHostBenefit({ ...safeCandidate, verification: { ...safeCandidate.verification, verifier: 'model-self-critique' } }).decision).toBe('shadow-only');
    expect(evaluateHostBenefit({ ...safeCandidate, verification: { ...safeCandidate.verification, observedAtMs: 1 } }).decision).toBe('shadow-only');
    expect(evaluateHostBenefit({ ...safeCandidate, risk: 'medium' }).decision).toBe('shadow-only');
    expect(evaluateHostBenefit({ ...safeCandidate, reversible: false }).decision).toBe('shadow-only');
  });

  it('rejects independently verified regressions and guardrail breaches', () => {
    expect(evaluateHostBenefit({
      ...safeCandidate,
      verification: { ...safeCandidate.verification, candidateValue: 80 },
    })).toMatchObject({ decision: 'reject', reasons: ['independently-verified-regression'] });
    expect(evaluateHostBenefit({
      ...safeCandidate,
      verification: { ...safeCandidate.verification, guardrailsPassed: false },
    })).toMatchObject({ decision: 'reject', reasons: ['guardrail-breach'] });
  });

  it('fails closed for malformed candidates and policies', () => {
    expect(evaluateHostBenefit(null as unknown as HostBenefitCandidate).decision).toBe('reject');
    expect(evaluateHostBenefit(safeCandidate, null as unknown as typeof DEFAULT_HOST_BENEFIT_POLICY).decision).toBe('reject');
    expect(evaluateHostBenefit({ ...safeCandidate, expectedBenefitScore: 101 }).decision).toBe('reject');
  });

  it('does not mutate the candidate or policy', () => {
    const candidate = Object.freeze({ ...safeCandidate });
    const policy = Object.freeze({ ...DEFAULT_HOST_BENEFIT_POLICY });
    expect(() => evaluateHostBenefit(candidate, policy)).not.toThrow();
    expect(candidate).toEqual(safeCandidate);
    expect(policy).toEqual(DEFAULT_HOST_BENEFIT_POLICY);
  });
});
