import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RESOURCE_TREND_POLICY,
  ResourceTrendEstimator,
  type ResourceTrendSample,
} from './resource-trend-forecast.js';

describe('ResourceTrendEstimator', () => {
  const policy = {
    ...DEFAULT_RESOURCE_TREND_POLICY,
    maxSampleAgeMs: 30_000,
    maxSampleGapMs: 15_000,
    horizonMs: 60_000,
  };

  it('forecasts steady memory and CPU trends using a bounded short horizon', () => {
    const estimator = new ResourceTrendEstimator(8);
    for (let i = 0; i < 5; i += 1) {
      expect(estimator.add({
        observedAtMs: 100_000 + i * 10_000,
        memoryUsedMb: 100 + i * 10,
        cpuLoadPct: 20 + i * 5,
      })).toBe(true);
    }

    expect(estimator.forecast(140_000, policy)).toEqual({
      generatedAtMs: 140_000,
      horizonMs: 60_000,
      confidencePct: 100,
      memoryUsedMb: 200,
      cpuLoadPct: 70,
    });
  });

  it('supports the default one-minute host monitoring cadence', () => {
    const estimator = new ResourceTrendEstimator();
    const startAtMs = 600_000;
    for (let i = 0; i < 5; i += 1) {
      estimator.add({
        observedAtMs: startAtMs + i * 60_000,
        memoryUsedMb: 500 + i * 30,
        cpuLoadPct: 20 + i * 3,
      });
    }
    const forecast = estimator.forecast(startAtMs + 4 * 60_000);
    expect(forecast?.horizonMs).toBe(60_000);
    expect(forecast?.memoryUsedMb).toBe(650);
    expect(forecast?.cpuLoadPct).toBe(35);
  });

  it('does not forecast with insufficient samples or stale observations', () => {
    const estimator = new ResourceTrendEstimator();
    for (let i = 0; i < 4; i += 1) {
      estimator.add({ observedAtMs: 100_000 + i * 10_000, memoryUsedMb: 100 + i });
    }
    expect(estimator.forecast(130_000, policy)).toBeNull();
    estimator.add({ observedAtMs: 140_000, memoryUsedMb: 104 });
    expect(estimator.forecast(1_000_000, policy)).toBeNull();
  });

  it('rejects non-monotonic timestamps and malformed resource readings', () => {
    const estimator = new ResourceTrendEstimator();
    expect(estimator.add({ observedAtMs: 10_000, memoryUsedMb: 100 })).toBe(true);
    expect(estimator.add({ observedAtMs: 10_000, memoryUsedMb: 101 })).toBe(false);
    expect(estimator.add({ observedAtMs: 20_000, cpuLoadPct: 101 })).toBe(false);
    expect(estimator.add({ observedAtMs: -1, memoryUsedMb: 100 })).toBe(false);
    expect(estimator.size).toBe(1);
  });

  it('omits a noisy metric while retaining a separately stable metric', () => {
    const estimator = new ResourceTrendEstimator(8);
    const memory = [100, 190, 70, 180, 110];
    for (let i = 0; i < 5; i += 1) {
      estimator.add({
        observedAtMs: 100_000 + i * 10_000,
        memoryUsedMb: memory[i],
        cpuLoadPct: 40,
      });
    }
    const forecast = estimator.forecast(140_000, policy);
    expect(forecast).not.toBeNull();
    expect(forecast?.cpuLoadPct).toBe(40);
    expect(forecast?.memoryUsedMb).toBeUndefined();
  });

  it('rejects forecasts when sample gaps exceed policy limits', () => {
    const estimator = new ResourceTrendEstimator();
    [100_000, 110_000, 120_000, 160_001, 170_000].forEach((observedAtMs, i) => {
      estimator.add({ observedAtMs, memoryUsedMb: 100 + i * 10 });
    });
    expect(estimator.forecast(170_000, policy)).toBeNull();
  });

  it('bounds its history and returns defensive numeric forecasts', () => {
    const estimator = new ResourceTrendEstimator(5);
    let lastSample: ResourceTrendSample = { observedAtMs: 100_000, memoryUsedMb: 100 };
    for (let i = 0; i < 8; i += 1) {
      lastSample = { observedAtMs: 100_000 + i * 10_000, memoryUsedMb: 100 + i * 10 };
      estimator.add(lastSample);
    }
    lastSample.memoryUsedMb = 999_999;
    expect(estimator.size).toBe(5);
    expect(estimator.forecast(170_000, { ...policy, minimumSamples: 5 })?.memoryUsedMb).toBe(230);
    estimator.clear();
    expect(estimator.size).toBe(0);
    expect(estimator.forecast(170_000, policy)).toBeNull();
  });

  it('fails closed for invalid policies and clamps CPU predictions to the valid range', () => {
    const estimator = new ResourceTrendEstimator();
    for (let i = 0; i < 5; i += 1) {
      estimator.add({ observedAtMs: 100_000 + i * 10_000, cpuLoadPct: 90 + i * 2 });
    }
    expect(estimator.forecast(140_000, { ...policy, maxSampleGapMs: 0 })).toBeNull();
    expect(estimator.forecast(140_000, { ...policy, minimumSamples: 4 })).toBeNull();
    expect(() => new ResourceTrendEstimator(4)).toThrow('invalid-resource-trend-window');
    expect(estimator.forecast(140_000, policy)?.cpuLoadPct).toBe(100);
  });
});
