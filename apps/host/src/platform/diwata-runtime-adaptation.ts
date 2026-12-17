import {
  collectAndPlanRuntimeAdaptation,
  ResourceTrendEstimator,
  type RuntimeAdaptationCycleResult,
  type RuntimeAdaptationPolicy,
  type RuntimeTelemetryReaders,
} from '@cindy/maker-core';
import type { MachineStatus } from '@cindy/device-link';

const BYTES_PER_MB = 1024 * 1024;
const DEFAULT_TELEMETRY_TIMEOUT_MS = 2_500;

export interface HostRuntimeAdaptationPorts {
  readMachineStatus(): Promise<MachineStatus>;
  /** Retain one estimator instance across collection cycles; it stores numeric samples only. */
  trendEstimator?: ResourceTrendEstimator;
}

export interface HostRuntimeAdaptationOptions {
  nowMs?: number;
  telemetryTimeoutMs?: number;
  policy?: RuntimeAdaptationPolicy;
}

function unavailableCycle(unavailableMetrics: string[]): RuntimeAdaptationCycleResult {
  return {
    telemetry: {
      status: 'unavailable',
      snapshot: null,
      acceptedMetrics: [],
      unavailableMetrics,
    },
    plan: null,
  };
}

/**
 * Adapts the host's existing canonical machine-status reader to maker-core's
 * allowlisted telemetry contract. The status read is performed once per cycle.
 *
 * The memory metric describes whole-device memory pressure. It is deliberately
 * not presented as DIWATA's resident-process-group RSS; the 300–500 MB product
 * target still requires separate process-tree profiling and device benchmarks.
 */
export async function collectHostRuntimeAdaptation(
  ports: HostRuntimeAdaptationPorts,
  options: HostRuntimeAdaptationOptions = {},
): Promise<RuntimeAdaptationCycleResult> {
  if (ports === null || typeof ports !== 'object' || typeof ports.readMachineStatus !== 'function') {
    return unavailableCycle([]);
  }

  const timeoutMs = options.telemetryTimeoutMs ?? DEFAULT_TELEMETRY_TIMEOUT_MS;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let status: MachineStatus | null = null;
  try {
    status = await Promise.race([
      Promise.resolve().then(() => ports.readMachineStatus()),
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    status = null;
  } finally {
    clearTimeout(timeout);
  }

  if (!status) {
    return unavailableCycle(ports.trendEstimator ? ['memory', 'cpu', 'forecast'] : ['memory', 'cpu']);
  }

  const capturedAtMs = Date.parse(status.capturedAt);
  if (!Number.isFinite(capturedAtMs) || capturedAtMs < 0) {
    return unavailableCycle(ports.trendEstimator ? ['memory', 'cpu', 'forecast'] : ['memory', 'cpu']);
  }

  const memoryStatus = status.memory && typeof status.memory === 'object' ? status.memory : null;
  const cpuStatus = status.cpu && typeof status.cpu === 'object' ? status.cpu : null;
  const totalBytes = memoryStatus?.totalBytes;
  const availableBytes = memoryStatus?.availableBytes;
  const memoryIsValid = typeof totalBytes === 'number'
    && Number.isFinite(totalBytes)
    && totalBytes > 0
    && typeof availableBytes === 'number'
    && Number.isFinite(availableBytes)
    && availableBytes >= 0;
  const safeTotalBytes = typeof totalBytes === 'number' ? totalBytes : 0;
  const safeAvailableBytes = typeof availableBytes === 'number' ? availableBytes : 0;
  const available = memoryIsValid ? Math.min(safeTotalBytes, safeAvailableBytes) : 0;
  const memoryReading = memoryIsValid
    ? { usedMb: (safeTotalBytes - available) / BYTES_PER_MB, budgetMb: safeTotalBytes / BYTES_PER_MB }
    : null;

  const busyPercent = cpuStatus?.busyPercent ?? null;
  const cpuReading = busyPercent !== null
    && Number.isFinite(busyPercent)
    && busyPercent >= 0
    && busyPercent <= 100
    ? busyPercent
    : null;

  const readers: RuntimeTelemetryReaders = {
    memory: (signal) => {
      if (signal.aborted || !memoryReading) throw new Error('host-memory-reading-unavailable');
      return memoryReading;
    },
    cpuLoadPct: (signal) => {
      if (signal.aborted || cpuReading === null) throw new Error('host-cpu-reading-unavailable');
      return cpuReading;
    },
  };

  if (ports.trendEstimator) {
    const sample = {
      observedAtMs: capturedAtMs,
      ...(memoryReading ? { memoryUsedMb: memoryReading.usedMb } : {}),
      ...(cpuReading !== null ? { cpuLoadPct: cpuReading } : {}),
    };
    ports.trendEstimator.add(sample);
    const forecast = ports.trendEstimator.forecast(options.nowMs ?? capturedAtMs);
    if (forecast) {
      readers.forecast = (signal) => {
        if (signal.aborted) throw new Error('host-forecast-reading-unavailable');
        return forecast;
      };
    }
  }

  return collectAndPlanRuntimeAdaptation(readers, options.nowMs ?? capturedAtMs, {
    telemetryTimeoutMs: timeoutMs,
    ...(options.policy ? { policy: options.policy } : {}),
  });
}
