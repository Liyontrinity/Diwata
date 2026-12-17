import assert from 'node:assert/strict';
import test from 'node:test';
import type { MachineStatus } from '@cindy/device-link';
import { HostRuntimeAdaptationService } from './diwata-runtime-adaptation-service.js';

const GB = 1024 ** 3;

function machineStatus(): MachineStatus {
  return {
    capturedAt: new Date().toISOString(),
    cpu: { logicalCores: 8, busyPercent: 40, loadAverage1m: 1 },
    memory: { totalBytes: 8 * GB, availableBytes: 4 * GB },
    disk: null,
    idleSeconds: 0,
    onBattery: false,
    runningTasks: 0,
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

test('starts immediately, runs single-flight cycles, and schedules the next bounded cycle', async () => {
  let reads = 0;
  let cycles = 0;
  const scheduled: Array<{ callback: () => void; delayMs: number }> = [];
  const cancelled: unknown[] = [];
  const service = new HostRuntimeAdaptationService({
    async readMachineStatus() {
      reads += 1;
      return machineStatus();
    },
  }, {
    intervalMs: 30_000,
    async onCycle() { cycles += 1; },
    schedule(callback, delayMs) {
      scheduled.push({ callback, delayMs });
      return scheduled.length;
    },
    cancel(handle) { cancelled.push(handle); },
  });

  assert.equal(service.start(), true);
  assert.equal(service.start(), false);
  await flush();
  await flush();

  assert.equal(reads, 1);
  assert.equal(cycles, 1);
  assert.equal(service.getLatest()?.telemetry.status, 'complete');
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].delayMs, 30_000);

  scheduled[0].callback();
  await flush();
  await flush();
  assert.equal(reads, 2);
  assert.equal(cycles, 2);
  assert.equal(scheduled.length, 2);

  service.stop();
  assert.equal(service.isRunning, false);
  assert.deepEqual(cancelled, [2]);
});

test('stopping during an in-flight read prevents the result from restarting the service', async () => {
  let resolveStatus!: (value: MachineStatus) => void;
  const pending = new Promise<MachineStatus>((resolve) => { resolveStatus = resolve; });
  const scheduled: Array<() => void> = [];
  const service = new HostRuntimeAdaptationService({
    readMachineStatus: () => pending,
  }, {
    intervalMs: 30_000,
    schedule(callback) { scheduled.push(callback); return callback; },
    cancel() {},
  });

  assert.equal(service.start(), true);
  await flush();
  service.stop();
  resolveStatus(machineStatus());
  await flush();
  await flush();

  assert.equal(service.isRunning, false);
  assert.equal(service.getLatest(), null);
  assert.equal(scheduled.length, 0);
});

test('observer errors do not terminate monitoring and are reported separately', async () => {
  let errors = 0;
  const scheduled: Array<() => void> = [];
  const service = new HostRuntimeAdaptationService({
    async readMachineStatus() { return machineStatus(); },
  }, {
    intervalMs: 30_000,
    onCycle() { throw new Error('observer-failure'); },
    onError(error) {
      assert.match(String(error), /observer-failure/);
      errors += 1;
    },
    schedule(callback) { scheduled.push(callback); return callback; },
    cancel() {},
  });

  service.start();
  await flush();
  await flush();
  assert.equal(errors, 1);
  assert.equal(service.isRunning, true);
  assert.equal(scheduled.length, 1);
  service.stop();
});

test('rejects unsafe polling intervals', () => {
  assert.throws(() => new HostRuntimeAdaptationService({
    async readMachineStatus() { return machineStatus(); },
  }, { intervalMs: 1_000 }), /invalid-host-adaptation-interval/);
});
