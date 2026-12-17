export type RuntimeThermalState = 'nominal' | 'fair' | 'serious' | 'critical' | 'unknown';
export type RuntimeNetworkState = 'online' | 'degraded' | 'offline' | 'unknown';

export interface RuntimeAdaptationForecast {
  generatedAtMs: number;
  horizonMs: number;
  confidencePct: number;
  memoryUsedMb?: number;
  cpuLoadPct?: number;
  thermalState?: RuntimeThermalState;
}

export interface RuntimeAdaptationSnapshot {
  observedAtMs: number;
  memoryUsedMb?: number;
  memoryBudgetMb?: number;
  cpuLoadPct?: number;
  batteryPct?: number;
  thermalState?: RuntimeThermalState;
  networkState?: RuntimeNetworkState;
  activeTasks?: number;
  maxConcurrentTasks?: number;
  queuedTasks?: number;
  contextUtilizationPct?: number;
  forecast?: RuntimeAdaptationForecast;
}

export type RuntimeAdaptationAction =
  | 'reduce-concurrency'
  | 'defer-background-maintenance'
  | 'checkpoint-long-tasks'
  | 'pause-remote-provider-work'
  | 'compact-ephemeral-cache'
  | 'reduce-context-load';

export interface RuntimeAdaptationRecommendation {
  action: RuntimeAdaptationAction;
  priority: 'high' | 'normal';
  reasons: string[];
}

export interface RuntimeAdaptationPlan {
  status: 'adapt' | 'no-change' | 'insufficient-data';
  observedAtMs: number | null;
  recommendations: RuntimeAdaptationRecommendation[];
  reason?: 'invalid-snapshot' | 'stale-snapshot' | 'clock-skew' | 'no-usable-signals';
}

export interface RuntimeAdaptationPolicy {
  maxObservationAgeMs: number;
  memoryPressureRatio: number;
  criticalMemoryPressureRatio: number;
  highCpuLoadPct: number;
  lowBatteryPct: number;
  highContextUtilizationPct: number;
  minimumForecastConfidencePct?: number;
  maxForecastHorizonMs?: number;
}

export const DEFAULT_RUNTIME_ADAPTATION_POLICY: Readonly<RuntimeAdaptationPolicy> = Object.freeze({
  maxObservationAgeMs: 30_000,
  memoryPressureRatio: 0.85,
  criticalMemoryPressureRatio: 0.95,
  highCpuLoadPct: 90,
  lowBatteryPct: 15,
  highContextUtilizationPct: 85,
  minimumForecastConfidencePct: 85,
  maxForecastHorizonMs: 300_000,
});

function isFiniteNonNegative(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function isPercent(value: number | undefined): value is number {
  return isFiniteNonNegative(value) && value <= 100;
}

function validSnapshot(snapshot: RuntimeAdaptationSnapshot): boolean {
  if (snapshot === null || typeof snapshot !== 'object') return false;
  if (!Number.isFinite(snapshot.observedAtMs) || snapshot.observedAtMs < 0) return false;
  if (snapshot.memoryUsedMb !== undefined && !isFiniteNonNegative(snapshot.memoryUsedMb)) return false;
  if (snapshot.memoryBudgetMb !== undefined && (!isFiniteNonNegative(snapshot.memoryBudgetMb) || snapshot.memoryBudgetMb === 0)) return false;
  if (snapshot.cpuLoadPct !== undefined && !isPercent(snapshot.cpuLoadPct)) return false;
  if (snapshot.batteryPct !== undefined && !isPercent(snapshot.batteryPct)) return false;
  if (snapshot.contextUtilizationPct !== undefined && !isPercent(snapshot.contextUtilizationPct)) return false;
  for (const value of [snapshot.activeTasks, snapshot.maxConcurrentTasks, snapshot.queuedTasks]) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) return false;
  }
  if (snapshot.thermalState !== undefined && !['nominal', 'fair', 'serious', 'critical', 'unknown'].includes(snapshot.thermalState)) return false;
  if (snapshot.networkState !== undefined && !['online', 'degraded', 'offline', 'unknown'].includes(snapshot.networkState)) return false;
  if (snapshot.forecast !== undefined) {
    const forecast = snapshot.forecast;
    if (forecast === null || typeof forecast !== 'object') return false;
    if (!Number.isFinite(forecast.generatedAtMs) || forecast.generatedAtMs < 0) return false;
    if (!Number.isFinite(forecast.horizonMs) || forecast.horizonMs <= 0) return false;
    if (!isPercent(forecast.confidencePct)) return false;
    if (forecast.memoryUsedMb !== undefined && !isFiniteNonNegative(forecast.memoryUsedMb)) return false;
    if (forecast.cpuLoadPct !== undefined && !isPercent(forecast.cpuLoadPct)) return false;
    if (forecast.thermalState !== undefined && !['nominal', 'fair', 'serious', 'critical', 'unknown'].includes(forecast.thermalState)) return false;
  }
  return true;
}

function validPolicy(policy: RuntimeAdaptationPolicy): boolean {
  if (policy === null || typeof policy !== 'object') return false;
  return Number.isSafeInteger(policy.maxObservationAgeMs)
    && policy.maxObservationAgeMs > 0
    && Number.isFinite(policy.memoryPressureRatio)
    && policy.memoryPressureRatio > 0
    && policy.memoryPressureRatio < 1
    && Number.isFinite(policy.criticalMemoryPressureRatio)
    && policy.criticalMemoryPressureRatio >= policy.memoryPressureRatio
    && policy.criticalMemoryPressureRatio <= 1
    && isPercent(policy.highCpuLoadPct)
    && isPercent(policy.lowBatteryPct)
    && isPercent(policy.highContextUtilizationPct)
    && (policy.minimumForecastConfidencePct === undefined || isPercent(policy.minimumForecastConfidencePct))
    && (policy.maxForecastHorizonMs === undefined || (Number.isSafeInteger(policy.maxForecastHorizonMs) && policy.maxForecastHorizonMs > 0));
}

export function planRuntimeAdaptation(
  snapshot: RuntimeAdaptationSnapshot,
  nowMs: number,
  policy: RuntimeAdaptationPolicy = DEFAULT_RUNTIME_ADAPTATION_POLICY,
): RuntimeAdaptationPlan {
  if (!validSnapshot(snapshot) || !Number.isFinite(nowMs) || nowMs < 0 || !validPolicy(policy)) {
    return { status: 'insufficient-data', observedAtMs: null, recommendations: [], reason: 'invalid-snapshot' };
  }
  if (snapshot.observedAtMs > nowMs) {
    return { status: 'insufficient-data', observedAtMs: snapshot.observedAtMs, recommendations: [], reason: 'clock-skew' };
  }
  if (nowMs - snapshot.observedAtMs > policy.maxObservationAgeMs) {
    return { status: 'insufficient-data', observedAtMs: snapshot.observedAtMs, recommendations: [], reason: 'stale-snapshot' };
  }

  const forecast = snapshot.forecast;
  const minimumForecastConfidencePct = policy.minimumForecastConfidencePct ?? 85;
  const maxForecastHorizonMs = policy.maxForecastHorizonMs ?? 300_000;
  const forecastIsUsable = forecast !== undefined
    && forecast.generatedAtMs <= nowMs
    && nowMs - forecast.generatedAtMs <= policy.maxObservationAgeMs
    && forecast.horizonMs <= maxForecastHorizonMs
    && forecast.confidencePct >= minimumForecastConfidencePct;

  const hasUsableSignal =
    (snapshot.memoryUsedMb !== undefined && snapshot.memoryBudgetMb !== undefined)
    || snapshot.cpuLoadPct !== undefined
    || snapshot.batteryPct !== undefined
    || (snapshot.thermalState !== undefined && snapshot.thermalState !== 'unknown')
    || (snapshot.networkState !== undefined && snapshot.networkState !== 'unknown')
    || (snapshot.activeTasks !== undefined && snapshot.maxConcurrentTasks !== undefined)
    || snapshot.contextUtilizationPct !== undefined
    || (forecastIsUsable && (
      (forecast.memoryUsedMb !== undefined && snapshot.memoryBudgetMb !== undefined)
      || forecast.cpuLoadPct !== undefined
      || (forecast.thermalState !== undefined && forecast.thermalState !== 'unknown')
    ));

  if (!hasUsableSignal) {
    return {
      status: 'insufficient-data',
      observedAtMs: snapshot.observedAtMs,
      recommendations: [],
      reason: 'no-usable-signals',
    };
  }

  const reasons = new Map<RuntimeAdaptationAction, { priority: 'high' | 'normal'; reasons: string[] }>();
  const recommend = (action: RuntimeAdaptationAction, reason: string, priority: 'high' | 'normal' = 'normal') => {
    const current = reasons.get(action) ?? { priority, reasons: [] };
    if (priority === 'high') current.priority = 'high';
    current.reasons.push(reason);
    reasons.set(action, current);
  };

  if (snapshot.memoryUsedMb !== undefined && snapshot.memoryBudgetMb !== undefined) {
    const ratio = snapshot.memoryUsedMb / snapshot.memoryBudgetMb;
    if (ratio >= policy.memoryPressureRatio) {
      const critical = ratio >= policy.criticalMemoryPressureRatio;
      recommend('reduce-concurrency', critical ? 'critical-memory-pressure' : 'high-memory-pressure', critical ? 'high' : 'normal');
      recommend('compact-ephemeral-cache', 'memory-pressure', critical ? 'high' : 'normal');
      recommend('defer-background-maintenance', 'memory-pressure', critical ? 'high' : 'normal');
    }
  }

  if (snapshot.cpuLoadPct !== undefined && snapshot.cpuLoadPct >= policy.highCpuLoadPct) {
    recommend('reduce-concurrency', 'high-cpu-load');
    recommend('defer-background-maintenance', 'high-cpu-load');
  }
  if (snapshot.thermalState === 'serious' || snapshot.thermalState === 'critical') {
    recommend('reduce-concurrency', 'thermal-pressure', 'high');
    recommend('defer-background-maintenance', 'thermal-pressure', 'high');
  }
  if (snapshot.batteryPct !== undefined && snapshot.batteryPct <= policy.lowBatteryPct) {
    recommend('defer-background-maintenance', 'low-battery');
  }
  if (snapshot.networkState === 'offline') {
    recommend('pause-remote-provider-work', 'network-offline', 'high');
    recommend('checkpoint-long-tasks', 'network-offline');
  } else if (snapshot.networkState === 'degraded') {
    recommend('checkpoint-long-tasks', 'network-degraded');
  }
  if (snapshot.contextUtilizationPct !== undefined && snapshot.contextUtilizationPct >= policy.highContextUtilizationPct) {
    recommend('reduce-context-load', 'high-context-utilization');
  }
  if (snapshot.activeTasks !== undefined && snapshot.maxConcurrentTasks !== undefined) {
    if (snapshot.activeTasks > snapshot.maxConcurrentTasks) {
      recommend('reduce-concurrency', 'scheduler-over-capacity', 'high');
      recommend('defer-background-maintenance', 'scheduler-over-capacity', 'high');
    } else if (
      snapshot.activeTasks >= snapshot.maxConcurrentTasks
      && (snapshot.queuedTasks ?? 0) > 0
    ) {
      recommend('defer-background-maintenance', 'scheduler-at-capacity');
    }
  }

  if (forecastIsUsable && forecast) {
    if (forecast.memoryUsedMb !== undefined && snapshot.memoryBudgetMb !== undefined) {
      const predictedMemoryRatio = forecast.memoryUsedMb / snapshot.memoryBudgetMb;
      if (predictedMemoryRatio >= policy.memoryPressureRatio) {
        const critical = predictedMemoryRatio >= policy.criticalMemoryPressureRatio;
        recommend('reduce-concurrency', 'predicted-memory-pressure', critical ? 'high' : 'normal');
        recommend('defer-background-maintenance', 'predicted-memory-pressure', critical ? 'high' : 'normal');
        recommend('compact-ephemeral-cache', 'predicted-memory-pressure', critical ? 'high' : 'normal');
      }
    }
    if (forecast.cpuLoadPct !== undefined && forecast.cpuLoadPct >= policy.highCpuLoadPct) {
      recommend('reduce-concurrency', 'predicted-high-cpu-load', 'high');
      recommend('defer-background-maintenance', 'predicted-high-cpu-load', 'high');
    }
    if (forecast.thermalState === 'serious' || forecast.thermalState === 'critical') {
      recommend('reduce-concurrency', 'predicted-thermal-pressure', 'high');
      recommend('defer-background-maintenance', 'predicted-thermal-pressure', 'high');
    }
  }

  const recommendations = [...reasons.entries()].map(([action, value]) => ({
    action,
    priority: value.priority,
    reasons: value.reasons,
  }));
  return {
    status: recommendations.length > 0 ? 'adapt' : 'no-change',
    observedAtMs: snapshot.observedAtMs,
    recommendations,
  };
}
