import { describe, expect, it, vi } from 'vitest';
import { collectRuntimeTelemetry } from './runtime-telemetry.js';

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
    }, 70_000);
    expect(result.status).toBe('complete');
    expect(maximumActive).toBe(2);
  });
});
