import assert from 'node:assert/strict';
import test from 'node:test';
import type { MachineStatus } from '@cindy/device-link';
import { ResourceTrendEstimator } from '@cindy/maker-core';
import { collectHostRuntimeAdaptation } from './diwata-runtime-adaptation.js';

const GB = 1024 ** 3;

function machineStatus(overrides: Partial<MachineStatus> = {}): MachineStatus {
  return {
    capturedAt: new Date().toISOString(),
    cpu: { logicalCores: 8, busyPercent: 95, loadAverage1m: 1 },
    memory: { totalBytes: 8 * GB, availableBytes: 1 * GB },
    disk: { freeBytes: 20 * GB, totalBytes: 100 * GB },
    idleSeconds: 0,
    onBattery: false,
    runningTasks: 2,
    ...overrides,
  };
}

test('reuses the existing machine snapshot and plans from valid device memory and CPU readings', async () => {
  let reads = 0;
  const result = await collectHostRuntimeAdaptation({
    async readMachineStatus() {
      reads += 1;
      return machineStatus();
    },
  }, { nowMs: Date.now() });

  assert.equal(reads, 1);
  assert.equal(result.telemetry.status, 'complete');
  assert.deepEqual(result.telemetry.acceptedMetrics, ['memory', 'cpu']);
  assert.equal(result.telemetry.snapshot?.memoryUsedMb, 7 * 1024);
  assert.equal(result.telemetry.snapshot?.memoryBudgetMb, 8 * 1024);
  assert.equal(result.telemetry.snapshot?.cpuLoadPct, 95);
  assert.equal(result.plan?.status, 'adapt');
  assert.ok(result.plan?.recommendations.some((item) => item.action === 'reduce-concurrency'));
});

test('keeps valid CPU telemetry when device memory is unavailable', async () => {
  const result = await collectHostRuntimeAdaptation({
    async readMachineStatus() {
      return machineStatus({ memory: { totalBytes: 8 * GB, availableBytes: null } });
    },
  }, { nowMs: Date.now() });

  assert.equal(result.telemetry.status, 'partial');
  assert.deepEqual(result.telemetry.acceptedMetrics, ['cpu']);
  assert.deepEqual(result.telemetry.unavailableMetrics, ['memory']);
  assert.equal(result.telemetry.snapshot?.memoryUsedMb, undefined);
  assert.equal(result.telemetry.snapshot?.cpuLoadPct, 95);
  assert.equal(result.plan?.status, 'adapt');
});

test('does not invent a healthy snapshot when the host status reader fails', async () => {
  const result = await collectHostRuntimeAdaptation({
    async readMachineStatus() {
      throw new Error('private host diagnostic');
    },
  }, { nowMs: Date.now() });

  assert.equal(result.telemetry.status, 'unavailable');
  assert.equal(result.telemetry.snapshot, null);
  assert.equal(result.plan, null);
  assert.equal(JSON.stringify(result).includes('private host diagnostic'), false);
});

test('feeds bounded numeric history into predictive preemptive resource recommendations', async () => {
  const estimator = new ResourceTrendEstimator();
  const totalBytes = 8 * GB;
  const startAtMs = Date.now() - 40_000;
  let finalResult: Awaited<ReturnType<typeof collectHostRuntimeAdaptation>> | null = null;

  for (let i = 0; i < 5; i += 1) {
    const observedAtMs = startAtMs + i * 10_000;
    const usedMb = 7_000 + i * 10;
    finalResult = await collectHostRuntimeAdaptation({
      async readMachineStatus() {
        return machineStatus({
          capturedAt: new Date(observedAtMs).toISOString(),
          cpu: { logicalCores: 8, busyPercent: 80 + i * 4, loadAverage1m: 1 },
          memory: { totalBytes, availableBytes: totalBytes - usedMb * 1024 * 1024 },
        });
      },
      trendEstimator: estimator,
    }, { nowMs: observedAtMs });
  }

  assert.equal(estimator.size, 5);
  assert.equal(finalResult?.telemetry.snapshot?.forecast?.memoryUsedMb, 7_100);
  assert.equal(finalResult?.telemetry.snapshot?.forecast?.cpuLoadPct, 100);
  assert.equal(finalResult?.plan?.status, 'adapt');
  assert.ok(finalResult?.plan?.recommendations.some((item) => item.reasons.includes('predicted-memory-pressure')));
  assert.ok(finalResult?.plan?.recommendations.some((item) => item.reasons.includes('predicted-high-cpu-load')));
});

test('rejects invalid ports without attempting a host read', async () => {
  const result = await collectHostRuntimeAdaptation(null as never, { nowMs: Date.now() });
  assert.equal(result.telemetry.status, 'unavailable');
  assert.equal(result.plan, null);
});
