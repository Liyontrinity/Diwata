// Durable checkpoint and resume record store for DIWATA (AEGIS section 43).
//
// A checkpoint captures the full state of a long-running task so it can be
// resumed after an interruption: task and execution id, current state,
// completed and pending steps with dependencies, last verified result,
// required permissions, outstanding risks, retry count, deadline, and
// recovery instructions. Idempotency keys and a side-effect ledger prevent
// duplicate side effects. A missing or corrupt store file is treated as
// empty and never crashes the app. Writes are atomic (temp file + rename).

import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { withLock } from '../locking/crossProcessLock.js';

export type CheckpointStepStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'skipped';

export interface CheckpointStep {
  id: string;
  title: string;
  status: CheckpointStepStatus;
  dependencies?: string[];
}

export interface CheckpointRecord {
  id: string;
  taskId: string;
  executionId: string;
  currentState: string;
  completedSteps: string[];
  pendingSteps: string[];
  dependencies: Record<string, string[]>;
  steps: CheckpointStep[];
  lastVerifiedResult: unknown;
  requiredPermissions: string[];
  outstandingRisks: string[];
  retryCount: number;
  deadline: string | null;
  recoveryInstructions: string;
  idempotencyKeys: Record<string, string>;
  sideEffects: Record<string, boolean>;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCheckpointInput {
  id?: string;
  taskId: string;
  executionId: string;
  currentState?: string;
  completedSteps?: string[];
  pendingSteps?: string[];
  dependencies?: Record<string, string[]>;
  steps?: CheckpointStep[];
  lastVerifiedResult?: unknown;
  requiredPermissions?: string[];
  outstandingRisks?: string[];
  retryCount?: number;
  deadline?: string | null;
  recoveryInstructions?: string;
  idempotencyKeys?: Record<string, string>;
  sideEffects?: Record<string, boolean>;
}

export interface CreateCheckpointStoreOptions {
  filePath: string;
  lockFile?: string;
}

export interface CheckpointStore {
  readonly filePath: string;
  readonly lockFile: string;
  runExclusive<T>(fn: () => T | Promise<T>): Promise<T>;
  saveCheckpoint(input: CreateCheckpointInput): Promise<CheckpointRecord>;
  getCheckpoint(taskId: string, executionId: string): Promise<CheckpointRecord | null>;
  getCheckpointById(id: string): Promise<CheckpointRecord | null>;
  listCheckpoints(): Promise<CheckpointRecord[]>;
  deleteCheckpoint(id: string): Promise<boolean>;
  markStep(
    id: string,
    stepId: string,
    status: CheckpointStepStatus,
    result?: unknown,
  ): Promise<CheckpointRecord | null>;
  recordSideEffect(id: string, key: string): Promise<CheckpointRecord | null>;
  hasSideEffect(id: string, key: string): Promise<boolean>;
  incrementRetry(id: string): Promise<CheckpointRecord | null>;
  canRetry(id: string, maxRetries: number): Promise<boolean>;
  reload(): Promise<number>;
}

const STEP_STATUSES: CheckpointStepStatus[] = [
  'pending',
  'running',
  'done',
  'failed',
  'skipped',
];

function isStepStatus(v: unknown): v is CheckpointStepStatus {
  return typeof v === 'string' && (STEP_STATUSES as string[]).includes(v);
}

function isStep(v: unknown): v is CheckpointStep {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  if (typeof s.id !== 'string' || typeof s.title !== 'string') return false;
  if (!isStepStatus(s.status)) return false;
  if (s.dependencies !== undefined) {
    if (!Array.isArray(s.dependencies)) return false;
    if (!s.dependencies.every((d) => typeof d === 'string')) return false;
  }
  return true;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

function isDependencies(v: unknown): v is Record<string, string[]> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return Object.values(o).every(isStringArray);
}

function isStringRecord(v: unknown): v is Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return Object.values(o).every((x) => typeof x === 'string');
}

function isBooleanRecord(v: unknown): v is Record<string, boolean> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return Object.values(o).every((x) => typeof x === 'boolean');
}

function isCheckpoint(v: unknown): v is CheckpointRecord {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.taskId === 'string' &&
    typeof r.executionId === 'string' &&
    typeof r.currentState === 'string' &&
    isStringArray(r.completedSteps) &&
    isStringArray(r.pendingSteps) &&
    isDependencies(r.dependencies) &&
    Array.isArray(r.steps) &&
    r.steps.every(isStep) &&
    typeof r.retryCount === 'number' &&
    Number.isFinite(r.retryCount) &&
    (r.deadline === null || typeof r.deadline === 'string') &&
    typeof r.recoveryInstructions === 'string' &&
    isStringRecord(r.idempotencyKeys) &&
    isBooleanRecord(r.sideEffects) &&
    typeof r.createdAt === 'string' &&
    typeof r.updatedAt === 'string' &&
    Array.isArray(r.requiredPermissions) &&
    r.requiredPermissions.every((x) => typeof x === 'string') &&
    Array.isArray(r.outstandingRisks) &&
    r.outstandingRisks.every((x) => typeof x === 'string')
  );
}

interface Snapshot {
  checkpoints: Record<string, CheckpointRecord>;
}

function emptySnapshot(): Snapshot {
  return { checkpoints: {} };
}

async function readSnapshot(filePath: string): Promise<Snapshot> {
  let text: string;
  try {
    text = await fs.readFile(filePath, 'utf8');
  } catch {
    return emptySnapshot();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return emptySnapshot();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return emptySnapshot();
  }
  const obj = parsed as Record<string, unknown>;
  const checkpoints: Record<string, CheckpointRecord> = {};
  const raw = obj.checkpoints;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (isCheckpoint(val)) {
        checkpoints[key] = val;
      }
    }
  }
  return { checkpoints };
}

async function writeSnapshot(filePath: string, snapshot: Snapshot): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  await fs.writeFile(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
  try {
    await fs.rename(tmp, filePath);
  } catch (err) {
    try {
      await fs.unlink(tmp);
    } catch {
      // ignore
    }
    throw err;
  }
}

function compositeKey(taskId: string, executionId: string): string {
  return `${taskId}::${executionId}`;
}

function normalize(input: CreateCheckpointInput): CheckpointRecord {
  const now = new Date().toISOString();
  const id = input.id ?? `ckpt-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const steps = (input.steps ?? []).map((s) => ({ ...s }));
  const completedSteps = input.completedSteps ?? steps.filter((s) => s.status === 'done').map((s) => s.id);
  const pendingSteps =
    input.pendingSteps ?? steps.filter((s) => s.status !== 'done' && s.status !== 'skipped').map((s) => s.id);
  const dependencies = input.dependencies ?? {};
  for (const step of steps) {
    if (step.dependencies && step.dependencies.length > 0) {
      dependencies[step.id] = step.dependencies;
    }
  }
  return {
    id,
    taskId: input.taskId,
    executionId: input.executionId,
    currentState: input.currentState ?? 'created',
    completedSteps: [...completedSteps],
    pendingSteps: [...pendingSteps],
    dependencies: { ...dependencies },
    steps,
    lastVerifiedResult: input.lastVerifiedResult ?? null,
    requiredPermissions: [...(input.requiredPermissions ?? [])],
    outstandingRisks: [...(input.outstandingRisks ?? [])],
    retryCount: input.retryCount ?? 0,
    deadline: input.deadline ?? null,
    recoveryInstructions: input.recoveryInstructions ?? '',
    idempotencyKeys: { ...(input.idempotencyKeys ?? {}) },
    sideEffects: { ...(input.sideEffects ?? {}) },
    createdAt: now,
    updatedAt: now,
  };
}

export function createCheckpointStore(
  options: CreateCheckpointStoreOptions,
): CheckpointStore {
  const filePath = options.filePath;
  const lockFile = options.lockFile ?? path.join(path.dirname(filePath), '.checkpoint.lock.db');
  const lockResource = `checkpoint:${filePath}`;
  let snapshot: Snapshot = emptySnapshot();
  let loaded = false;

  async function ensureLoaded(force = false): Promise<void> {
    if (loaded && !force) return;
    snapshot = await readSnapshot(filePath);
    loaded = true;
  }

  async function persist(): Promise<void> {
    await writeSnapshot(filePath, snapshot);
  }

  function findRecord(id: string): CheckpointRecord | undefined {
    if (snapshot.checkpoints[id]) return snapshot.checkpoints[id];
    for (const r of Object.values(snapshot.checkpoints)) {
      if (r.id === id) return r;
    }
    return undefined;
  }

  function keyFor(taskId: string, executionId: string): string {
    return compositeKey(taskId, executionId);
  }

  let inLock = false;
  async function withStoreLock<T>(fn: () => Promise<T>): Promise<T> {
    if (inLock) {
      await ensureLoaded(true);
      return fn();
    }
    return withLock(lockFile, lockResource, async () => {
      inLock = true;
      try {
        await ensureLoaded(true);
        return await fn();
      } finally {
        inLock = false;
      }
    });
  }

  return {
    filePath,
    lockFile,
    async saveCheckpoint(input) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        const record = normalize(input);
        const existing = snapshot.checkpoints[keyFor(record.taskId, record.executionId)];
        if (existing) {
          record.createdAt = existing.createdAt;
        }
        snapshot.checkpoints[keyFor(record.taskId, record.executionId)] = record;
        await persist();
        return record;
      });
    },
    async getCheckpoint(taskId, executionId) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        return snapshot.checkpoints[keyFor(taskId, executionId)] ?? null;
      });
    },
    async getCheckpointById(id) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        const direct = snapshot.checkpoints[id];
        if (direct) return direct;
        const found = findRecord(id);
        return found ?? null;
      });
    },
    async listCheckpoints() {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        return Object.values(snapshot.checkpoints);
      });
    },
    async deleteCheckpoint(id) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        let removed = false;
        if (snapshot.checkpoints[id]) {
          delete snapshot.checkpoints[id];
          removed = true;
        } else {
          for (const k of Object.keys(snapshot.checkpoints)) {
            if (snapshot.checkpoints[k].id === id) {
              delete snapshot.checkpoints[k];
              removed = true;
              break;
            }
          }
        }
        if (removed) await persist();
        return removed;
      });
    },
    async markStep(id, stepId, status, result) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        const record = findRecord(id);
        if (!record) return null;
        const now = new Date().toISOString();
        const step = record.steps.find((s) => s.id === stepId);
        if (step) step.status = status;
        if (status === 'done') {
          if (!record.completedSteps.includes(stepId)) record.completedSteps.push(stepId);
          record.pendingSteps = record.pendingSteps.filter((s) => s !== stepId);
        } else if (status === 'pending' || status === 'running' || status === 'failed') {
          if (!record.pendingSteps.includes(stepId) && !record.completedSteps.includes(stepId)) {
            record.pendingSteps.push(stepId);
          }
        }
        if (result !== undefined) record.lastVerifiedResult = result;
        record.updatedAt = now;
        const key = keyFor(record.taskId, record.executionId);
        snapshot.checkpoints[key] = record;
        await persist();
        return record;
      });
    },
    async recordSideEffect(id, key) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        const record = findRecord(id);
        if (!record) return null;
        record.sideEffects[key] = true;
        record.updatedAt = new Date().toISOString();
        const composite = keyFor(record.taskId, record.executionId);
        snapshot.checkpoints[composite] = record;
        await persist();
        return record;
      });
    },
    async hasSideEffect(id, key) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        const record = findRecord(id);
        if (!record) return false;
        return record.sideEffects[key] === true;
      });
    },
    async incrementRetry(id) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        const record = findRecord(id);
        if (!record) return null;
        record.retryCount += 1;
        record.updatedAt = new Date().toISOString();
        const composite = keyFor(record.taskId, record.executionId);
        snapshot.checkpoints[composite] = record;
        await persist();
        return record;
      });
    },
    async canRetry(id, maxRetries) {
      return withStoreLock(async () => {
        await ensureLoaded(true);
        const record = findRecord(id);
        if (!record) return false;
        return record.retryCount < maxRetries;
      });
    },
    async reload() {
      return withStoreLock(async () => {
        loaded = false;
        await ensureLoaded(true);
        return Object.keys(snapshot.checkpoints).length;
      });
    },
    async runExclusive<T>(fn: () => T | Promise<T>): Promise<T> {
      if (inLock) return await fn();
      return withLock(lockFile, lockResource, async () => {
        inLock = true;
        try {
          await ensureLoaded(true);
          return await fn();
        } finally {
          inLock = false;
        }
      });
    },
  };
}
