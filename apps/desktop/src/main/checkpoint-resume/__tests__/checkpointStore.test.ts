import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createCheckpointStore } from '../checkpointStore.js';
import {
  reconstructLastVerifiedState,
  didActionLand,
  runIdempotentSideEffect,
  retryWithinLimit,
  resumeCheckpoint,
} from '../checkpointResume.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'checkpoint-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('checkpointStore', () => {
  it('a checkpoint survives a restart', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store1 = createCheckpointStore({ filePath });
    await store1.saveCheckpoint({
      taskId: 't1',
      executionId: 'e1',
      currentState: 'running',
      completedSteps: ['a'],
      pendingSteps: ['b'],
      recoveryInstructions: 'resume b',
    });
    const store2 = createCheckpointStore({ filePath });
    const rec = await store2.getCheckpoint('t1', 'e1');
    expect(rec).not.toBeNull();
    expect(rec?.completedSteps).toEqual(['a']);
    expect(rec?.pendingSteps).toEqual(['b']);
  });

  it('a corrupt or missing store does not crash', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store1 = createCheckpointStore({ filePath });
    expect(await store1.listCheckpoints()).toEqual([]);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(filePath, '{bad', 'utf8');
    const store2 = createCheckpointStore({ filePath });
    expect(await store2.listCheckpoints()).toEqual([]);
    expect(await store2.reload()).toBe(0);
  });

  it('crash between steps: resume reconstructs completed and pending', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store1 = createCheckpointStore({ filePath });
    const rec = await store1.saveCheckpoint({
      taskId: 't2',
      executionId: 'e2',
      currentState: 'running',
      completedSteps: ['step1'],
      pendingSteps: ['step2', 'step3'],
      steps: [
        { id: 'step1', title: 's1', status: 'done' },
        { id: 'step2', title: 's2', status: 'pending' },
        { id: 'step3', title: 's3', status: 'pending' },
      ],
      recoveryInstructions: 'continue from step2',
    });
    // simulate crash: new process
    const store2 = createCheckpointStore({ filePath });
    const loaded = await store2.getCheckpoint('t2', 'e2');
    expect(loaded).not.toBeNull();
    const state = reconstructLastVerifiedState(loaded!);
    expect(state.completedSteps).toEqual(['step1']);
    expect(state.pendingSteps).toEqual(['step2', 'step3']);
    expect(state.currentState).toBe('running');
  });

  it('resume after restart uses persisted retry count', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store1 = createCheckpointStore({ filePath });
    await store1.saveCheckpoint({ taskId: 't3', executionId: 'e3', retryCount: 2 });
    await store1.incrementRetry((await store1.getCheckpoint('t3', 'e3'))!.id);
    const store2 = createCheckpointStore({ filePath });
    const rec = await store2.getCheckpoint('t3', 'e3');
    expect(rec?.retryCount).toBe(3);
    const r = await resumeCheckpoint(store2, 't3', 'e3', {}, {});
    expect(r.canResume).toBe(true);
    expect(r.reconstructed?.retryCount).toBe(3);
  });

  it('a step that reports success but did not land is not recorded', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({
      taskId: 't4',
      executionId: 'e4',
      idempotencyKeys: { stepA: 'key-a' },
      sideEffects: {},
    });
    const verify = vi.fn(async () => false); // did not land
    const effect = vi.fn(async () => {}); // reports success
    const { result } = await runIdempotentSideEffect(
      store,
      rec,
      'stepA',
      'key-a',
      effect,
      verify,
    );
    expect(effect).toHaveBeenCalled();
    expect(result.landed).toBe(false);
    expect(result.skipped).toBe(false);
    const updated = await store.getCheckpointById(rec.id);
    expect(updated?.sideEffects['key-a']).not.toBe(true);
  });

  it('didActionLand returns false when verification fails', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({ taskId: 't5', executionId: 'e5' });
    const landed = await didActionLand(rec, 'stepX', async () => false);
    expect(landed).toBe(false);
  });

  it('didActionLand returns true when side effect recorded', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({
      taskId: 't6',
      executionId: 'e6',
      idempotencyKeys: { stepY: 'key-y' },
      sideEffects: { 'key-y': true },
    });
    const landed = await didActionLand(rec, 'stepY', async () => false);
    expect(landed).toBe(true);
  });

  it('a duplicate side effect must not happen', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({
      taskId: 't7',
      executionId: 'e7',
      idempotencyKeys: { stepZ: 'key-z' },
      sideEffects: {},
    });
    await store.recordSideEffect(rec.id, 'key-z');
    const refreshed = (await store.getCheckpointById(rec.id))!;
    const effect = vi.fn(async () => {});
    const verify = vi.fn(async () => true);
    const { result } = await runIdempotentSideEffect(
      store,
      refreshed,
      'stepZ',
      'key-z',
      effect,
      verify,
    );
    expect(effect).not.toHaveBeenCalled();
    expect(result.skipped).toBe(true);
    expect(result.landed).toBe(true);
  });

  it('a duplicate side effect is skipped when it landed without record', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({
      taskId: 't8',
      executionId: 'e8',
      idempotencyKeys: {},
      sideEffects: {},
    });
    const effect = vi.fn(async () => {});
    const verify = vi.fn(async () => true); // already landed
    const { result } = await runIdempotentSideEffect(
      store,
      rec,
      'stepW',
      'key-w',
      effect,
      verify,
    );
    expect(effect).not.toHaveBeenCalled();
    expect(result.skipped).toBe(true);
    expect(result.landed).toBe(true);
  });

  it('retry that exceeds the count is blocked', () => {
    const rec = {
      id: 'r',
      taskId: 't',
      executionId: 'e',
      currentState: 'x',
      completedSteps: [],
      pendingSteps: [],
      dependencies: {},
      steps: [],
      lastVerifiedResult: null,
      requiredPermissions: [],
      outstandingRisks: [],
      retryCount: 5,
      deadline: null,
      recoveryInstructions: '',
      idempotencyKeys: {},
      sideEffects: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const r = retryWithinLimit(rec as any, 5);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('retry_count_exceeded');
  });

  it('retry within limit is allowed', () => {
    const rec = {
      id: 'r2',
      taskId: 't',
      executionId: 'e',
      currentState: 'x',
      completedSteps: [],
      pendingSteps: [],
      dependencies: {},
      steps: [],
      lastVerifiedResult: null,
      requiredPermissions: [],
      outstandingRisks: [],
      retryCount: 2,
      deadline: null,
      recoveryInstructions: '',
      idempotencyKeys: {},
      sideEffects: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const r = retryWithinLimit(rec as any, 5);
    expect(r.ok).toBe(true);
  });

  it('markStep updates completed and pending', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({
      taskId: 't9',
      executionId: 'e9',
      completedSteps: [],
      pendingSteps: ['s1'],
      steps: [{ id: 's1', title: 'step', status: 'pending' }],
    });
    const updated = await store.markStep(rec.id, 's1', 'done', 'ok');
    expect(updated?.completedSteps).toContain('s1');
    expect(updated?.pendingSteps).not.toContain('s1');
    expect(updated?.lastVerifiedResult).toBe('ok');
  });

  it('canRetry reflects retry count vs max', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({ taskId: 't10', executionId: 'e10', retryCount: 4 });
    expect(await store.canRetry(rec.id, 5)).toBe(true);
    await store.incrementRetry(rec.id);
    expect(await store.canRetry(rec.id, 5)).toBe(false);
  });

  it('environmentChanged detects diff', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({
      taskId: 't11',
      executionId: 'e11',
      lastVerifiedResult: { env: { cwd: '/a' } },
    });
    const r = await resumeCheckpoint(store, 't11', 'e11', { cwd: '/a' }, { cwd: '/b' });
    expect(r.envChanged).toBe(true);
  });
});
