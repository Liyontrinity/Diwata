import {
  ResourceTrendEstimator,
  type RuntimeAdaptationCycleResult,
  type RuntimeAdaptationPolicy,
} from '@cindy/maker-core';
import type { MachineStatus } from '@cindy/device-link';
import { collectHostRuntimeAdaptation } from './diwata-runtime-adaptation.js';

const DEFAULT_INTERVAL_MS = 60_000;
const MIN_INTERVAL_MS = 30_000;
const MAX_INTERVAL_MS = 3_600_000;

export interface HostRuntimeAdaptationServicePorts {
  readMachineStatus(): Promise<MachineStatus>;
}

export interface HostRuntimeAdaptationServiceOptions {
  intervalMs?: number;
  telemetryTimeoutMs?: number;
  policy?: RuntimeAdaptationPolicy;
  onCycle?(result: RuntimeAdaptationCycleResult): void | Promise<void>;
  onError?(error: unknown): void;
  /** Injectable clock scheduling is intended for deterministic lifecycle tests. */
  schedule?(callback: () => void, delayMs: number): unknown;
  cancel?(handle: unknown): void;
}

export class HostRuntimeAdaptationService {
  private readonly estimator = new ResourceTrendEstimator();
  private readonly intervalMs: number;
  private readonly schedule: (callback: () => void, delayMs: number) => unknown;
  private readonly cancel: (handle: unknown) => void;
  private running = false;
  private cycleActive = false;
  private timer: unknown | null = null;
  private latest: RuntimeAdaptationCycleResult | null = null;

  constructor(
    private readonly ports: HostRuntimeAdaptationServicePorts,
    private readonly options: HostRuntimeAdaptationServiceOptions = {},
  ) {
    this.intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
    if (!Number.isSafeInteger(this.intervalMs) || this.intervalMs < MIN_INTERVAL_MS || this.intervalMs > MAX_INTERVAL_MS) {
      throw new RangeError('invalid-host-adaptation-interval');
    }
    this.schedule = options.schedule ?? ((callback, delayMs) => setTimeout(callback, delayMs));
    this.cancel = options.cancel ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  get isRunning(): boolean {
    return this.running;
  }

  getLatest(): RuntimeAdaptationCycleResult | null {
    return this.latest;
  }

  start(): boolean {
    if (this.running || this.cycleActive) return false;
    this.running = true;
    void this.runCycle();
    return true;
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) {
      this.cancel(this.timer);
      this.timer = null;
    }
  }

  private reportError(error: unknown): void {
    try {
      this.options.onError?.(error);
    } catch {
      // Observer failures cannot break the monitoring lifecycle.
    }
  }

  private async runCycle(): Promise<void> {
    if (!this.running || this.cycleActive) return;
    this.cycleActive = true;
    try {
      const result = await collectHostRuntimeAdaptation({
        readMachineStatus: () => this.ports.readMachineStatus(),
        trendEstimator: this.estimator,
      }, {
        telemetryTimeoutMs: this.options.telemetryTimeoutMs,
        policy: this.options.policy,
      });
      if (this.running) {
        this.latest = result;
        try {
          await this.options.onCycle?.(result);
        } catch (error) {
          this.reportError(error);
        }
      }
    } catch (error) {
      this.reportError(error);
    } finally {
      this.cycleActive = false;
      if (this.running) {
        try {
          this.timer = this.schedule(() => {
            this.timer = null;
            void this.runCycle();
          }, this.intervalMs);
        } catch (error) {
          this.running = false;
          this.reportError(error);
        }
      }
    }
  }
}
