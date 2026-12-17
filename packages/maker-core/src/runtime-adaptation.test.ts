import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RUNTIME_ADAPTATION_POLICY,
  planRuntimeAdaptation,
  type RuntimeAdaptationSnapshot,
} from './runtime-adaptation.js';

describe('planRuntimeAdaptation', () => {
  const now = 100_000;

  it('reports insufficient data when no actionable telemetry signal is available', () => {
    expect(planRuntimeAdaptation({ observedAtMs: now }, now)).toEqual({
      status: 'insufficient-data',
      observedAtMs: now,
      recommendations: [],
      reason: 'no-usable-signals',
    });
    expect(planRuntimeAdaptation({
      observedAtMs: now,
      thermalState: 'unknown',
      networkState: 'unknown',
    }, now).reason).toBe('no-usable-signals');
    expect(planRuntimeAdaptation({
      observedAtMs: now,
      memoryUsedMb: 120,
    }, now).reason).toBe('no-usable-signals');
  });

  it('returns no change for a healthy runtime snapshot', () => {
    const snapshot: RuntimeAdaptationSnapshot = {
      observedAtMs: now,
      memoryUsedMb: 180,
      memoryBudgetMb: 400,
      cpuLoadPct: 30,
      batteryPct: 80,
      thermalState: 'nominal',
      networkState: 'online',
      activeTasks: 1,
      maxConcurrentTasks: 3,
      queuedTasks: 0,
      contextUtilizationPct: 35,
    };
    expect(planRuntimeAdaptation(snapshot, now)).toEqual({
      status: 'no-change',
      observedAtMs: now,
      recommendations: [],
    });
  });

  it('recommends bounded resource relief for critical memory and thermal pressure', () => {
    const plan = planRuntimeAdaptation({
      observedAtMs: now,
      memoryUsedMb: 390,
      memoryBudgetMb: 400,
      thermalState: 'critical',
      activeTasks: 3,
      maxConcurrentTasks: 3,
      queuedTasks: 2,
    }, now);
    expect(plan.status).toBe('adapt');
    expect(plan.recommendations).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'reduce-concurrency', priority: 'high' }),
      expect.objectContaining({ action: 'compact-ephemeral-cache', priority: 'high' }),
      expect.objectContaining({ action: 'defer-background-maintenance', priority: 'high' }),
    ]));
  });

  it('pauses remote work and checkpoints long tasks when the network is offline', () => {
    const plan = planRuntimeAdaptation({ observedAtMs: now, networkState: 'offline' }, now);
    expect(plan.recommendations).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'pause-remote-provider-work', priority: 'high' }),
      expect.objectContaining({ action: 'checkpoint-long-tasks' }),
    ]));
  });

  it('reduces context load before context utilization becomes saturated', () => {
    const plan = planRuntimeAdaptation({ observedAtMs: now, contextUtilizationPct: 90 }, now);
    expect(plan.recommendations).toContainEqual({
      action: 'reduce-context-load',
      priority: 'normal',
      reasons: ['high-context-utilization'],
    });
  });

  it('refuses stale, future-dated, and invalid snapshots', () => {
    expect(planRuntimeAdaptation({ observedAtMs: now - 30_001 }, now).reason).toBe('stale-snapshot');
    expect(planRuntimeAdaptation({ observedAtMs: now + 1 }, now).reason).toBe('clock-skew');
    expect(planRuntimeAdaptation({ observedAtMs: now, cpuLoadPct: 101 }, now).reason).toBe('invalid-snapshot');
    expect(planRuntimeAdaptation(null as unknown as RuntimeAdaptationSnapshot, now).reason).toBe('invalid-snapshot');
    expect(planRuntimeAdaptation(undefined as unknown as RuntimeAdaptationSnapshot, now).reason).toBe('invalid-snapshot');
    expect(planRuntimeAdaptation({ observedAtMs: now }, now, null as unknown as typeof DEFAULT_RUNTIME_ADAPTATION_POLICY).reason).toBe('invalid-snapshot');
  });

  it('accepts zero scheduler capacity and reports over-capacity observations', () => {
    expect(planRuntimeAdaptation({
      observedAtMs: now,
      activeTasks: 0,
      maxConcurrentTasks: 0,
      queuedTasks: 0,
    }, now).status).toBe('no-change');

    const queuedAtZeroCapacity = planRuntimeAdaptation({
      observedAtMs: now,
      activeTasks: 0,
      maxConcurrentTasks: 0,
      queuedTasks: 1,
    }, now);
    expect(queuedAtZeroCapacity.recommendations).toContainEqual({
      action: 'defer-background-maintenance',
      priority: 'normal',
      reasons: ['scheduler-at-capacity'],
    });

    const overCapacity = planRuntimeAdaptation({
      observedAtMs: now,
      activeTasks: 3,
      maxConcurrentTasks: 2,
      queuedTasks: 0,
    }, now);
    expect(overCapacity.recommendations).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'reduce-concurrency', priority: 'high' }),
      expect.objectContaining({ action: 'defer-background-maintenance', priority: 'high' }),
    ]));
  });

  it('does not mutate caller-owned snapshots or policy', () => {
    const snapshot = Object.freeze({ observedAtMs: now, memoryUsedMb: 390, memoryBudgetMb: 400 });
    const policy = Object.freeze({ ...DEFAULT_RUNTIME_ADAPTATION_POLICY });
    expect(() => planRuntimeAdaptation(snapshot, now, policy)).not.toThrow();
    expect(snapshot).toEqual({ observedAtMs: now, memoryUsedMb: 390, memoryBudgetMb: 400 });
    expect(policy).toEqual(DEFAULT_RUNTIME_ADAPTATION_POLICY);
  });

  it('preemptively recommends relief for a fresh, high-confidence resource forecast', () => {
    const plan = planRuntimeAdaptation({
      observedAtMs: now,
      memoryUsedMb: 180,
      memoryBudgetMb: 400,
      forecast: {
        generatedAtMs: now,
        horizonMs: 60_000,
        confidencePct: 92,
        memoryUsedMb: 390,
      },
    }, now);
    expect(plan.recommendations).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'reduce-concurrency', reasons: ['predicted-memory-pressure'] }),
      expect.objectContaining({ action: 'defer-background-maintenance', reasons: ['predicted-memory-pressure'] }),
    ]));
  });

  it('ignores low-confidence, stale, future-dated, and over-horizon forecasts', () => {
    const base = {
      observedAtMs: now,
      memoryUsedMb: 180,
      memoryBudgetMb: 400,
    };
    for (const forecast of [
      { generatedAtMs: now, horizonMs: 60_000, confidencePct: 50, memoryUsedMb: 390 },
      { generatedAtMs: now - 30_001, horizonMs: 60_000, confidencePct: 95, memoryUsedMb: 390 },
      { generatedAtMs: now + 1, horizonMs: 60_000, confidencePct: 95, memoryUsedMb: 390 },
      { generatedAtMs: now, horizonMs: 300_001, confidencePct: 95, memoryUsedMb: 390 },
    ]) {
      expect(planRuntimeAdaptation({ ...base, forecast }, now).status).toBe('no-change');
    }
  });

  it('rejects malformed forecasts instead of adapting from invalid predictions', () => {
    expect(planRuntimeAdaptation({
      observedAtMs: now,
      forecast: { generatedAtMs: now, horizonMs: 0, confidencePct: 95 },
    }, now).reason).toBe('invalid-snapshot');
  });

  it('keeps adaptation recommendations declarative rather than executing actions', () => {
    const plan = planRuntimeAdaptation({ observedAtMs: now, batteryPct: 5 }, now);
    expect(plan.recommendations[0]).toMatchObject({ action: 'defer-background-maintenance' });
    expect(plan).not.toHaveProperty('execute');
  });
});
