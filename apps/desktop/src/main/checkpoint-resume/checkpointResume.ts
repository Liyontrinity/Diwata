// Resume helpers for AEGIS section 43 checkpoints.
//
// Pure-ish helpers that operate on a CheckpointRecord and a store. They
// reconstruct the last verified state, detect environment changes, verify
// whether an unfinished action actually landed, run side effects at most
// once (idempotency keys), and enforce retry limits.

import type { CheckpointRecord, CheckpointStore } from './checkpointStore.js';

export interface EnvironmentSnapshot {
  // Caller-defined bag of environment facts (cwd, device serial, model, etc.)
  [key: string]: unknown;
}

export interface ReconstructedState {
  taskId: string;
  executionId: string;
  currentState: string;
  completedSteps: string[];
  pendingSteps: string[];
  lastVerifiedResult: unknown;
  retryCount: number;
  deadline: string | null;
  outstandingRisks: string[];
  recoveryInstructions: string;
}

export function reconstructLastVerifiedState(
  record: CheckpointRecord,
): ReconstructedState {
  return {
    taskId: record.taskId,
    executionId: record.executionId,
    currentState: record.currentState,
    completedSteps: [...record.completedSteps],
    pendingSteps: [...record.pendingSteps],
    lastVerifiedResult: record.lastVerifiedResult,
    retryCount: record.retryCount,
    deadline: record.deadline,
    outstandingRisks: [...record.outstandingRisks],
    recoveryInstructions: record.recoveryInstructions,
  };
}

export function environmentChanged(
  record: CheckpointRecord,
  baseline: EnvironmentSnapshot,
  current: EnvironmentSnapshot,
): boolean {
  // Compare only the keys the checkpoint recorded as relevant. We record the
  // baseline inside the checkpoint's lastVerifiedResult when it is an object
  // with an `env` field; otherwise compare the provided baseline/current.
  const baseEnv =
    record.lastVerifiedResult && typeof record.lastVerifiedResult === 'object' && !Array.isArray(record.lastVerifiedResult)
      ? ((record.lastVerifiedResult as Record<string, unknown>).env as EnvironmentSnapshot | undefined)
      : undefined;
  const a = baseEnv ?? baseline;
  const b = current;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) return true;
  }
  return false;
}

export async function didActionLand(
  record: CheckpointRecord,
  stepId: string,
  verify: () => boolean | Promise<boolean>,
): Promise<boolean> {
  // An action "landed" only if its side effect is recorded OR verification
  // confirms it. Never assume success without checking.
  const key = record.idempotencyKeys[stepId];
  if (key && record.sideEffects[key] === true) return true;
  try {
    return await verify();
  } catch {
    return false;
  }
}

export interface IdempotentResult {
  skipped: boolean;
  landed: boolean;
}

export async function runIdempotentSideEffect(
  store: CheckpointStore,
  record: CheckpointRecord,
  stepId: string,
  idempotencyKey: string,
  effect: () => Promise<void>,
  verify: () => boolean | Promise<boolean>,
): Promise<{ record: CheckpointRecord; result: IdempotentResult }> {
  const run = async (): Promise<{ record: CheckpointRecord; result: IdempotentResult }> => {
  // Refresh from the store under the lock so a concurrent process can never run
  // the same side effect twice.
  record = (await store.getCheckpointById(record.id)) ?? record;
  // If the side effect already landed, do not run it again.
  const existingKey = record.idempotencyKeys[stepId];
  const effectiveKey = existingKey ?? idempotencyKey;
  if (!record.idempotencyKeys[stepId]) {
    record.idempotencyKeys[stepId] = effectiveKey;
  }
  if (record.sideEffects[effectiveKey] === true) {
    // Already landed; verify to be safe, but do not re-run.
    const landed = await didActionLand(record, stepId, verify);
    return { record, result: { skipped: true, landed } };
  }
  // Check if it landed without our record (crash after effect, before record).
  const landedBefore = await verify();
  if (landedBefore) {
    await store.recordSideEffect(record.id, effectiveKey);
    const refreshed = (await store.getCheckpointById(record.id)) ?? record;
    refreshed.sideEffects[effectiveKey] = true;
    return { record: refreshed, result: { skipped: true, landed: true } };
  }
  // Run the effect once.
  await effect();
  // Verify it actually landed before recording.
  const landedAfter = await verify();
  if (!landedAfter) {
    // Effect reported success but did not land: do not record side effect.
    return { record, result: { skipped: false, landed: false } };
  }
  await store.recordSideEffect(record.id, effectiveKey);
  const refreshed = (await store.getCheckpointById(record.id)) ?? record;
  refreshed.sideEffects[effectiveKey] = true;
  return { record: refreshed, result: { skipped: false, landed: true } };
  };
  if (typeof store.runExclusive === 'function') {
    return store.runExclusive(run);
  }
  return run();
}

export function retryWithinLimit(
  record: CheckpointRecord,
  maxRetries: number,
): { ok: boolean; reason?: string } {
  if (record.retryCount >= maxRetries) {
    return { ok: false, reason: 'retry_count_exceeded' };
  }
  return { ok: true };
}

export async function resumeCheckpoint(
  store: CheckpointStore,
  taskId: string,
  executionId: string,
  envBaseline: EnvironmentSnapshot,
  currentEnv: EnvironmentSnapshot,
): Promise<{
  record: CheckpointRecord | null;
  reconstructed: ReconstructedState | null;
  envChanged: boolean;
  canResume: boolean;
  reason?: string;
}> {
  const record = await store.getCheckpoint(taskId, executionId);
  if (!record) {
    return { record: null, reconstructed: null, envChanged: false, canResume: false, reason: 'not_found' };
  }
  const envChangedFlag = environmentChanged(record, envBaseline, currentEnv);
  const retry = retryWithinLimit(record, 10);
  if (!retry.ok) {
    return {
      record,
      reconstructed: reconstructLastVerifiedState(record),
      envChanged: envChangedFlag,
      canResume: false,
      reason: retry.reason,
    };
  }
  return {
    record,
    reconstructed: reconstructLastVerifiedState(record),
    envChanged: envChangedFlag,
    canResume: true,
  };
}
