export interface ResourceTrendSample {
  observedAtMs: number;
  memoryUsedMb?: number;
  cpuLoadPct?: number;
}

export interface ResourceTrendPolicy {
  maxSamples: number;
  minimumSamples: number;
  maxSampleAgeMs: number;
  maxSampleGapMs: number;
  horizonMs: number;
  minimumConfidencePct: number;
}

export interface ResourceTrendForecast {
  generatedAtMs: number;
  horizonMs: number;
  confidencePct: number;
  memoryUsedMb?: number;
  cpuLoadPct?: number;
}

export const DEFAULT_RESOURCE_TREND_POLICY: Readonly<ResourceTrendPolicy> = Object.freeze({
  maxSamples: 12,
  minimumSamples: 5,
  maxSampleAgeMs: 300_000,
  maxSampleGapMs: 90_000,
  horizonMs: 60_000,
  minimumConfidencePct: 85,
});

interface MetricForecast {
  value: number;
  confidencePct: number;
}

function validPolicy(policy: ResourceTrendPolicy): boolean {
  return policy !== null
    && typeof policy === 'object'
    && Number.isSafeInteger(policy.maxSamples)
    && policy.maxSamples >= 2
    && policy.maxSamples <= 60
    && Number.isSafeInteger(policy.minimumSamples)
    && policy.minimumSamples >= 5
    && policy.minimumSamples <= policy.maxSamples
    && Number.isSafeInteger(policy.maxSampleAgeMs)
    && policy.maxSampleAgeMs > 0
    && Number.isSafeInteger(policy.maxSampleGapMs)
    && policy.maxSampleGapMs > 0
    && Number.isSafeInteger(policy.horizonMs)
    && policy.horizonMs > 0
    && Number.isFinite(policy.minimumConfidencePct)
    && policy.minimumConfidencePct >= 0
    && policy.minimumConfidencePct <= 100;
}

function validSample(sample: ResourceTrendSample): boolean {
  if (
    sample === null
    || typeof sample !== 'object'
    || !Number.isFinite(sample.observedAtMs)
    || sample.observedAtMs < 0
  ) return false;

  const hasMemory = sample.memoryUsedMb !== undefined;
  const hasCpu = sample.cpuLoadPct !== undefined;
  if (!hasMemory && !hasCpu) return false;
  if (hasMemory && (!Number.isFinite(sample.memoryUsedMb) || sample.memoryUsedMb! < 0)) return false;
  if (hasCpu && (!Number.isFinite(sample.cpuLoadPct) || sample.cpuLoadPct! < 0 || sample.cpuLoadPct! > 100)) return false;
  return true;
}

function forecastMetric(
  samples: readonly ResourceTrendSample[],
  key: 'memoryUsedMb' | 'cpuLoadPct',
  targetAtMs: number,
  minimumSamples: number,
): MetricForecast | null {
  const points = samples
    .filter((sample) => sample[key] !== undefined)
    .map((sample) => ({ x: sample.observedAtMs, y: sample[key]! }));

  if (points.length < minimumSamples) return null;

  const origin = points[0].x;
  const meanX = points.reduce((sum, point) => sum + (point.x - origin), 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;

  for (const point of points) {
    const dx = (point.x - origin) - meanX;
    const dy = point.y - meanY;
    covariance += dx * dy;
    varianceX += dx * dx;
    varianceY += dy * dy;
  }

  if (varianceX <= 0) return null;
  const slope = covariance / varianceX;
  const intercept = meanY - slope * meanX;
  const predictedAtTarget = intercept + slope * (targetAtMs - origin);

  let residualSumSquares = 0;
  for (const point of points) {
    const predicted = intercept + slope * (point.x - origin);
    const residual = point.y - predicted;
    residualSumSquares += residual * residual;
  }

  const rSquared = varianceY <= Number.EPSILON
    ? (residualSumSquares <= Number.EPSILON ? 1 : 0)
    : 1 - residualSumSquares / varianceY;
  const confidencePct = Math.max(0, Math.min(100, rSquared * 100));
  if (!Number.isFinite(predictedAtTarget) || confidencePct < 0) return null;

  const boundedValue = key === 'cpuLoadPct'
    ? Math.max(0, Math.min(100, predictedAtTarget))
    : Math.max(0, predictedAtTarget);

  return {
    value: boundedValue,
    confidencePct,
  };
}

/**
 * Bounded in-memory linear trend estimator for short-horizon resource forecasts.
 * It stores only numeric resource observations and never executes adaptations.
 */
export class ResourceTrendEstimator {
  private readonly samples: ResourceTrendSample[] = [];

  constructor(private readonly maxSamples = DEFAULT_RESOURCE_TREND_POLICY.maxSamples) {
    if (!Number.isSafeInteger(maxSamples) || maxSamples < 5 || maxSamples > 60) {
      throw new RangeError('invalid-resource-trend-window');
    }
  }

  get size(): number {
    return this.samples.length;
  }

  add(sample: ResourceTrendSample): boolean {
    if (!validSample(sample)) return false;
    const last = this.samples[this.samples.length - 1];
    if (last && sample.observedAtMs <= last.observedAtMs) return false;

    const copy: ResourceTrendSample = {
      observedAtMs: sample.observedAtMs,
      ...(sample.memoryUsedMb !== undefined ? { memoryUsedMb: sample.memoryUsedMb } : {}),
      ...(sample.cpuLoadPct !== undefined ? { cpuLoadPct: sample.cpuLoadPct } : {}),
    };
    this.samples.push(copy);
    if (this.samples.length > this.maxSamples) this.samples.splice(0, this.samples.length - this.maxSamples);
    return true;
  }

  forecast(
    nowMs: number = Date.now(),
    policy: ResourceTrendPolicy = DEFAULT_RESOURCE_TREND_POLICY,
  ): ResourceTrendForecast | null {
    if (!Number.isFinite(nowMs) || nowMs < 0 || !validPolicy(policy)) return null;
    const samples = this.samples.slice(-policy.maxSamples);
    if (samples.length < policy.minimumSamples) return null;

    const newest = samples[samples.length - 1];
    if (nowMs < newest.observedAtMs || nowMs - newest.observedAtMs > policy.maxSampleAgeMs) return null;

    for (let i = 1; i < samples.length; i += 1) {
      if (samples[i].observedAtMs - samples[i - 1].observedAtMs > policy.maxSampleGapMs) return null;
    }

    const targetAtMs = nowMs + policy.horizonMs;
    const memory = forecastMetric(samples, 'memoryUsedMb', targetAtMs, policy.minimumSamples);
    const cpu = forecastMetric(samples, 'cpuLoadPct', targetAtMs, policy.minimumSamples);
    const accepted = [
      memory && memory.confidencePct >= policy.minimumConfidencePct ? memory : null,
      cpu && cpu.confidencePct >= policy.minimumConfidencePct ? cpu : null,
    ].filter((item): item is MetricForecast => item !== null);

    if (accepted.length === 0) return null;

    return {
      generatedAtMs: nowMs,
      horizonMs: policy.horizonMs,
      confidencePct: Math.min(...accepted.map((item) => item.confidencePct)),
      ...(memory && memory.confidencePct >= policy.minimumConfidencePct ? { memoryUsedMb: memory.value } : {}),
      ...(cpu && cpu.confidencePct >= policy.minimumConfidencePct ? { cpuLoadPct: cpu.value } : {}),
    };
  }

  clear(): void {
    this.samples.length = 0;
  }
}
