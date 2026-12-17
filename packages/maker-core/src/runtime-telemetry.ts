import {
  planRuntimeAdaptation,
  type RuntimeAdaptationForecast,
  type RuntimeAdaptationPlan,
  type RuntimeAdaptationPolicy,
  type RuntimeAdaptationSnapshot,
  type RuntimeNetworkState,
  type RuntimeThermalState,
} from './runtime-adaptation.js';

export type RuntimeTelemetryMetric =
  | 'memory'
  | 'cpu'
  | 'battery'
  | 'thermal'
  | 'network'
  | 'scheduler'
  | 'context'
  | 'forecast';

export type RuntimeTelemetryStatus = 'complete' | 'partial' | 'unavailable';

export interface RuntimeMemoryReading {
  usedMb: number;
  budgetMb: number;
}

export interface RuntimeSchedulerReading {
  activeTasks: number;
  maxConcurrentTasks: number;
  queuedTasks: number;
}

export type RuntimeTelemetryReader = (signal: AbortSignal) => unknown | Promise<unknown>;

export interface RuntimeTelemetryReaders {
  memory?: RuntimeTelemetryReader;
  cpuLoadPct?: RuntimeTelemetryReader;
  batteryPct?: RuntimeTelemetryReader;
  thermalState?: RuntimeTelemetryReader;
  networkState?: RuntimeTelemetryReader;
  scheduler?: RuntimeTelemetryReader;
  contextUtilizationPct?: RuntimeTelemetryReader;
  forecast?: RuntimeTelemetryReader;
}

export interface RuntimeTelemetryCollection {
  status: RuntimeTelemetryStatus;
  snapshot: RuntimeAdaptationSnapshot | null;
  acceptedMetrics: RuntimeTelemetryMetric[];
  unavailableMetrics: RuntimeTelemetryMetric[];
}

interface ReadResult {
  configured: boolean;
  ok: boolean;
  value?: unknown;
}

function finiteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function percent(value: unknown): value is number {
  return finiteNonNegative(value) && value <= 100;
}

function integer(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isThermalState(value: unknown): value is RuntimeThermalState {
  return value === 'nominal' || value === 'fair' || value === 'serious'
    || value === 'critical' || value === 'unknown';
}

function isNetworkState(value: unknown): value is RuntimeNetworkState {
  return value === 'online' || value === 'degraded' || value === 'offline' || value === 'unknown';
}

function isMemoryReading(value: unknown): value is RuntimeMemoryReading {
  return record(value)
    && finiteNonNegative(value.usedMb)
    && finiteNonNegative(value.budgetMb)
    && value.budgetMb > 0;
}

function isSchedulerReading(value: unknown): value is RuntimeSchedulerReading {
  return record(value)
    && integer(value.activeTasks)
    && integer(value.maxConcurrentTasks)
    && integer(value.queuedTasks);
}

function copyForecast(value: RuntimeAdaptationForecast): RuntimeAdaptationForecast {
  return {
    generatedAtMs: value.generatedAtMs,
    horizonMs: value.horizonMs,
    confidencePct: value.confidencePct,
    ...(value.memoryUsedMb !== undefined ? { memoryUsedMb: value.memoryUsedMb } : {}),
    ...(value.cpuLoadPct !== undefined ? { cpuLoadPct: value.cpuLoadPct } : {}),
    ...(value.thermalState !== undefined ? { thermalState: value.thermalState } : {}),
  };
}

function isForecast(value: unknown): value is RuntimeAdaptationForecast {
  if (!record(value)) return false;
  if (!finiteNonNegative(value.generatedAtMs)
    || !finiteNonNegative(value.horizonMs)
    || value.horizonMs === 0
    || !percent(value.confidencePct)) return false;
  if (value.memoryUsedMb !== undefined && !finiteNonNegative(value.memoryUsedMb)) return false;
  if (value.cpuLoadPct !== undefined && !percent(value.cpuLoadPct)) return false;
  if (value.thermalState !== undefined && !isThermalState(value.thermalState)) return false;
  return true;
}

async function read(reader: RuntimeTelemetryReader | undefined, timeoutMs: number): Promise<ReadResult> {
  if (!reader) return { configured: false, ok: false };
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  try {
    const timeoutResult = new Promise<ReadResult>((resolve) => {
      timeout = setTimeout(() => {
        controller.abort();
        resolve({ configured: true, ok: false });
      }, timeoutMs);
    });
    const readResult = Promise.resolve().then(() => reader(controller.signal)).then(
      (value): ReadResult => ({ configured: true, ok: true, value }),
      (): ReadResult => ({ configured: true, ok: false }),
    );
    return await Promise.race([readResult, timeoutResult]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

export async function collectRuntimeTelemetry(
  readers: RuntimeTelemetryReaders,
  observedAtMs: number,
  timeoutMs = 1_500,
): Promise<RuntimeTelemetryCollection> {
  if (!Number.isFinite(observedAtMs) || observedAtMs < 0 || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || readers === null || typeof readers !== 'object') {
    return { status: 'unavailable', snapshot: null, acceptedMetrics: [], unavailableMetrics: [] };
  }

  const entries = await Promise.all([
    read(readers.memory, timeoutMs),
    read(readers.cpuLoadPct, timeoutMs),
    read(readers.batteryPct, timeoutMs),
    read(readers.thermalState, timeoutMs),
    read(readers.networkState, timeoutMs),
    read(readers.scheduler, timeoutMs),
    read(readers.contextUtilizationPct, timeoutMs),
    read(readers.forecast, timeoutMs),
  ]);
  const [memory, cpu, battery, thermal, network, scheduler, context, forecast] = entries;
  const snapshot: RuntimeAdaptationSnapshot = { observedAtMs };
  const acceptedMetrics: RuntimeTelemetryMetric[] = [];
  const unavailableMetrics: RuntimeTelemetryMetric[] = [];
  const configuredCount = entries.filter((entry) => entry.configured).length;

  const accept = (metric: RuntimeTelemetryMetric, result: ReadResult, valid: boolean): boolean => {
    if (!result.configured) return false;
    if (result.ok && valid) {
      acceptedMetrics.push(metric);
      return true;
    }
    unavailableMetrics.push(metric);
    return false;
  };

  if (accept('memory', memory, isMemoryReading(memory.value))) {
    const value = memory.value as RuntimeMemoryReading;
    snapshot.memoryUsedMb = value.usedMb;
    snapshot.memoryBudgetMb = value.budgetMb;
  }
  if (accept('cpu', cpu, percent(cpu.value))) snapshot.cpuLoadPct = cpu.value as number;
  if (accept('battery', battery, percent(battery.value))) snapshot.batteryPct = battery.value as number;
  if (accept('thermal', thermal, isThermalState(thermal.value))) snapshot.thermalState = thermal.value as RuntimeThermalState;
  if (accept('network', network, isNetworkState(network.value))) snapshot.networkState = network.value as RuntimeNetworkState;
  if (accept('scheduler', scheduler, isSchedulerReading(scheduler.value))) {
    const value = scheduler.value as RuntimeSchedulerReading;
    snapshot.activeTasks = value.activeTasks;
    snapshot.maxConcurrentTasks = value.maxConcurrentTasks;
    snapshot.queuedTasks = value.queuedTasks;
  }
  if (accept('context', context, percent(context.value))) snapshot.contextUtilizationPct = context.value as number;
  if (accept('forecast', forecast, isForecast(forecast.value))) snapshot.forecast = copyForecast(forecast.value as RuntimeAdaptationForecast);

  const status: RuntimeTelemetryStatus = acceptedMetrics.length === 0
    ? 'unavailable'
    : unavailableMetrics.length > 0 || acceptedMetrics.length !== configuredCount
      ? 'partial'
      : 'complete';

  return {
    status,
    snapshot: acceptedMetrics.length > 0 ? snapshot : null,
    acceptedMetrics,
    unavailableMetrics,
  };
}

export interface RuntimeAdaptationCycleResult {
  telemetry: RuntimeTelemetryCollection;
  plan: RuntimeAdaptationPlan | null;
}

export async function collectAndPlanRuntimeAdaptation(
  readers: RuntimeTelemetryReaders,
  nowMs: number,
  options: {
    telemetryTimeoutMs?: number;
    policy?: RuntimeAdaptationPolicy;
  } = {},
): Promise<RuntimeAdaptationCycleResult> {
  const telemetry = await collectRuntimeTelemetry(
    readers,
    nowMs,
    options.telemetryTimeoutMs ?? 1_500,
  );
  if (!telemetry.snapshot) return { telemetry, plan: null };
  const plan = planRuntimeAdaptation(
    telemetry.snapshot,
    nowMs,
    options.policy,
  );
  return { telemetry, plan };
}

