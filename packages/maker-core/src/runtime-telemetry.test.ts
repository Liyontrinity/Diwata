import { describe, expect, it } from 'vitest';
import { collectAndPlanRuntimeAdaptation, collectRuntimeTelemetry } from './runtime-telemetry.js';

describe('collectRuntimeTelemetry', () => {
  it('collects valid host metrics into the runtime planner snapshot', async () => {
    const result = await collectRuntimeTelemetry({
      memory: () => ({ usedMb: 240, budgetMb: 512 }),
      cpuLoadPct: () => 42,
      batteryPct: () => 73,
      thermalState: () => 'nominal',
      networkState: () => 'online',
      scheduler: () => ({ activeTasks: 2, maxConcurrentTasks: 4, queuedTasks: 1 }),
      contextUtilizationPct: () => 38,
      forecast: () => ({
        generatedAtMs: 10_000,
        horizonMs: 60_000,
        confidencePct: 91,
        memoryUsedMb: 300,
      }),
    }, 10_000);

    expect(result.status).toBe('complete');
    expect(result.snapshot).toEqual({
      observedAtMs: 10_000,
      memoryUsedMb: 240,
      memoryBudgetMb: 512,
      cpuLoadPct: 42,
      batteryPct: 73,
      thermalState: 'nominal',
      networkState: 'online',
      activeTasks: 2,
      maxConcurrentTasks: 4,
      queuedTasks: 1,
      contextUtilizationPct: 38,
      forecast: {
        generatedAtMs: 10_000,
        horizonMs: 60_000,
        confidencePct: 91,
        memoryUsedMb: 300,
      },
    });
    expect(result.acceptedMetrics).toHaveLength(8);
    expect(result.unavailableMetrics).toEqual([]);
  });

  it('returns a partial snapshot when an individual reader fails or returns invalid data', async () => {
    const result = await collectRuntimeTelemetry({
      memory: () => ({ usedMb: 400, budgetMb: 512 }),
      cpuLoadPct: () => Promise.reject(new Error('native probe failed')),
      batteryPct: () => 140,
      networkState: () => 'online',
    }, 20_000);

    expect(result.status).toBe('partial');
    expect(result.snapshot).toEqual({
      observedAtMs: 20_000,
      memoryUsedMb: 400,
      memoryBudgetMb: 512,
      networkState: 'online',
    });
    expect(result.unavailableMetrics).toEqual(['cpu', 'battery']);
  });

  it('returns unavailable rather than fabricating a healthy snapshot when no metric is usable', async () => {
    const result = await collectRuntimeTelemetry({
      memory: () => ({ usedMb: -1, budgetMb: 0 }),
      cpuLoadPct: () => Number.NaN,
      thermalState: () => 'hot',
    }, 30_000);

    expect(result).toEqual({
      status: 'unavailable',
      snapshot: null,
      acceptedMetrics: [],
      unavailableMetrics: ['memory', 'cpu', 'thermal'],
    });
  });

  it('does not collect or return arbitrary fields such as prompts, paths, tokens, or identifiers', async () => {
    const result = await collectRuntimeTelemetry({
      memory: () => ({
        usedMb: 200,
        budgetMb: 512,
        prompt: 'private text',
        workingDirectory: '/private/path',
        accessToken: 'secret',
        deviceId: 'device-id',
      }),
    }, 40_000);

    expect(result.snapshot).toEqual({
      observedAtMs: 40_000,
      memoryUsedMb: 200,
      memoryBudgetMb: 512,
    });
    expect(JSON.stringify(result)).not.toContain('private text');
    expect(JSON.stringify(result)).not.toContain('/private/path');
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(JSON.stringify(result)).not.toContain('device-id');
  });

  it('whitelists forecast fields and strips arbitrary attached metadata', async () => {
    const result = await collectRuntimeTelemetry({
      forecast: () => ({
        generatedAtMs: 45_000,
        horizonMs: 30_000,
        confidencePct: 90,
        memoryUsedMb: 300,
        prompt: 'private forecast context',
        accountId: 'account-secret',
      }),
    }, 45_000);
    expect(result.snapshot?.forecast).toEqual({
      generatedAtMs: 45_000,
      horizonMs: 30_000,
      confidencePct: 90,
      memoryUsedMb: 300,
    });
    expect(JSON.stringify(result)).not.toContain('private forecast context');
    expect(JSON.stringify(result)).not.toContain('account-secret');
  });

  it('does not expose exceptions thrown by native readers', async () => {
    const result = await collectRuntimeTelemetry({
      cpuLoadPct: () => { throw new Error('sensitive native exception detail'); },
    }, 50_000);

    expect(result.unavailableMetrics).toEqual(['cpu']);
    expect(JSON.stringify(result)).not.toContain('sensitive native exception detail');
  });

  it('rejects an invalid timestamp and handles an empty reader set', async () => {
    expect(await collectRuntimeTelemetry({ cpuLoadPct: () => 1 }, -1)).toMatchObject({
      status: 'unavailable',
      snapshot: null,
    });
    expect(await collectRuntimeTelemetry({}, 60_000)).toEqual({
      status: 'unavailable',
      snapshot: null,
      acceptedMetrics: [],
      unavailableMetrics: [],
    });
  });

  it('bounds slow native readers and marks timed-out metrics unavailable', async () => {
    const result = await collectRuntimeTelemetry({
      cpuLoadPct: () => new Promise(() => {}),
      batteryPct: () => 60,
    }, 70_000, 5);
    expect(result.status).toBe('partial');
    expect(result.snapshot).toEqual({ observedAtMs: 70_000, batteryPct: 60 });
    expect(result.unavailableMetrics).toEqual(['cpu']);
  });


  it('aborts cooperative readers when their collection deadline expires', async () => {
    let aborted = false;
    const result = await collectRuntimeTelemetry({
      cpuLoadPct: signal => new Promise(resolve => {
        signal.addEventListener('abort', () => {
          aborted = true;
          resolve(0);
        }, { once: true });
      }),
      batteryPct: () => 55,
    }, 90_000, 5);

    expect(aborted).toBe(true);
    expect(result.status).toBe('partial');
    expect(result.acceptedMetrics).toEqual(['battery']);
    expect(result.unavailableMetrics).toEqual(['cpu']);
  });

  it('connects collected telemetry to the adaptation planner without executing recommendations', async () => {
    const result = await collectAndPlanRuntimeAdaptation({
      memory: () => ({ usedMb: 460, budgetMb: 512 }),
      cpuLoadPct: () => 35,
    }, 90_000);
    expect(result.telemetry.status).toBe('complete');
    expect(result.plan?.status).toBe('adapt');
    expect(result.plan?.recommendations.map((item) => item.action)).toContain('reduce-concurrency');
  });

  it('keeps partial telemetry usable while returning no plan when every reader is unavailable', async () => {
    const partial = await collectAndPlanRuntimeAdaptation({
      memory: () => ({ usedMb: 460, budgetMb: 512 }),
      cpuLoadPct: () => Promise.reject(new Error('probe unavailable')),
    }, 91_000);
    expect(partial.telemetry.status).toBe('partial');
    expect(partial.plan?.status).toBe('adapt');

    const unavailable = await collectAndPlanRuntimeAdaptation({
      cpuLoadPct: () => Number.NaN,
    }, 92_000);
    expect(unavailable.telemetry.status).toBe('unavailable');
    expect(unavailable.plan).toBeNull();
  });

  it('reads configured metrics concurrently', async () => {
    let active = 0;
    let maximumActive = 0;
    const reader = async (value: number) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await Promise.resolve();
      active -= 1;
      return value;
    };
    const result = await collectRuntimeTelemetry({
      cpuLoadPct: () => reader(10),
      batteryPct: () => reader(80),
    }, 80_000);
    expect(result.status).toBe('complete');
    expect(maximumActive).toBe(2);
  });
});
