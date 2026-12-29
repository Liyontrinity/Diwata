// DEPRECATED (AEGIS legacy): use apps/desktop/src/main/memory/memoryStore.ts. Kept for migration/compatibility; new code should use the unified store.
// Durable memory and orchestration store for DIWATA piece 7.
//
// A small, self-contained store that survives a process restart. Every memory
// records its provenance (source, recordedAt, confidence). A correction flow
// replaces a wrong value and keeps the old value in an audit trail. A simple
// task plan (steps with status) can be saved and reloaded. A corrupt or
// missing store file is treated as empty and never crashes the app.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';

export interface MemoryProvenance {
  source: string;
  recordedAt: string;
  confidence: number;
}

export interface DurableMemory {
  id: string;
  value: unknown;
  provenance: MemoryProvenance;
  updatedAt: string;
}

export interface MemoryAuditEntry {
  memoryId: string;
  previousValue: unknown;
  previousProvenance: MemoryProvenance;
  replacedAt: string;
  reason?: string;
}

export type TaskPlanStepStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped';

export interface TaskPlanStep {
  id: string;
  title: string;
  status: TaskPlanStepStatus;
}

export interface TaskPlan {
  id: string;
  title: string;
  steps: TaskPlanStep[];
  createdAt: string;
  updatedAt: string;
}

export interface DurableMemoryStoreSnapshot {
  memories: Record<string, DurableMemory>;
  audit: Record<string, MemoryAuditEntry[]>;
  plans: Record<string, TaskPlan>;
}

export interface CreateDurableMemoryStoreOptions {
  filePath: string;
  readOnly?: boolean;
}

export interface DurableMemoryStore {
  readonly filePath: string;
  writeMemory(id: string, value: unknown, provenance: MemoryProvenance): Promise<DurableMemory>;
  readMemory(id: string): Promise<DurableMemory | null>;
  listMemories(): Promise<DurableMemory[]>;
  correctMemory(
    id: string,
    newValue: unknown,
    newProvenance: MemoryProvenance,
    reason?: string,
  ): Promise<{ memory: DurableMemory; audit: MemoryAuditEntry } | null>;
  auditTrail(id: string): Promise<MemoryAuditEntry[]>;
  savePlan(plan: TaskPlan): Promise<TaskPlan>;
  loadPlan(id: string): Promise<TaskPlan | null>;
  listPlans(): Promise<TaskPlan[]>;
  updateStep(planId: string, stepId: string, status: TaskPlanStepStatus): Promise<TaskPlan | null>;
  reload(): Promise<{ memories: number; plans: number }>;
}

function isProvenance(v: unknown): v is MemoryProvenance {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.source === 'string' &&
    typeof p.recordedAt === 'string' &&
    typeof p.confidence === 'number' &&
    Number.isFinite(p.confidence)
  );
}

function isMemory(v: unknown): v is DurableMemory {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const m = v as Record<string, unknown>;
  return (
    typeof m.id === 'string' &&
    isProvenance(m.provenance) &&
    typeof m.updatedAt === 'string'
  );
}

function isStep(v: unknown): v is TaskPlanStep {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.title === 'string' &&
    (s.status === 'pending' ||
      s.status === 'running' ||
      s.status === 'done' ||
      s.status === 'failed' ||
      s.status === 'skipped')
  );
}

function isPlan(v: unknown): v is TaskPlan {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.id === 'string' &&
    typeof p.title === 'string' &&
    Array.isArray(p.steps) &&
    p.steps.every(isStep) &&
    typeof p.createdAt === 'string' &&
    typeof p.updatedAt === 'string'
  );
}

function emptySnapshot(): DurableMemoryStoreSnapshot {
  return { memories: {}, audit: {}, plans: {} };
}

async function readSnapshot(filePath: string): Promise<DurableMemoryStoreSnapshot> {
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
  const memories: Record<string, DurableMemory> = {};
  const audit: Record<string, MemoryAuditEntry[]> = {};
  const plans: Record<string, TaskPlan> = {};

  const rawMemories = obj.memories;
  if (rawMemories && typeof rawMemories === 'object' && !Array.isArray(rawMemories)) {
    for (const [key, val] of Object.entries(rawMemories as Record<string, unknown>)) {
      if (isMemory(val)) {
        memories[key] = val;
      }
    }
  }

  const rawAudit = obj.audit;
  if (rawAudit && typeof rawAudit === 'object' && !Array.isArray(rawAudit)) {
    for (const [key, val] of Object.entries(rawAudit as Record<string, unknown>)) {
      if (Array.isArray(val)) {
        const entries = val.filter(
          (e): e is MemoryAuditEntry =>
            !!e &&
            typeof e === 'object' &&
            !Array.isArray(e) &&
            typeof (e as Record<string, unknown>).memoryId === 'string' &&
            typeof (e as Record<string, unknown>).replacedAt === 'string',
        );
        audit[key] = entries;
      }
    }
  }

  const rawPlans = obj.plans;
  if (rawPlans && typeof rawPlans === 'object' && !Array.isArray(rawPlans)) {
    for (const [key, val] of Object.entries(rawPlans as Record<string, unknown>)) {
      if (isPlan(val)) {
        plans[key] = val;
      }
    }
  }

  return { memories, audit, plans };
}

async function writeSnapshot(filePath: string, snapshot: DurableMemoryStoreSnapshot): Promise<void> {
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

export function createDurableMemoryStore(options: CreateDurableMemoryStoreOptions): DurableMemoryStore {
  const filePath = options.filePath;
  const readOnly = options.readOnly === true;
  let snapshot: DurableMemoryStoreSnapshot = emptySnapshot();
  let loaded = false;

  async function ensureLoaded(): Promise<void> {
    if (loaded) return;
    snapshot = await readSnapshot(filePath);
    loaded = true;
  }

  async function persist(): Promise<void> {
    await writeSnapshot(filePath, snapshot);
  }

  return {
    filePath,
    async writeMemory(id, value, provenance) {
      if (readOnly) throw new Error('legacy store is read-only');
      await ensureLoaded();
      const now = new Date().toISOString();
      const memory: DurableMemory = {
        id,
        value,
        provenance: { ...provenance, recordedAt: provenance.recordedAt || now },
        updatedAt: now,
      };
      snapshot.memories[id] = memory;
      await persist();
      return memory;
    },
    async readMemory(id) {
      await ensureLoaded();
      return snapshot.memories[id] ?? null;
    },
    async listMemories() {
      await ensureLoaded();
      return Object.values(snapshot.memories);
    },
    async correctMemory(id, newValue, newProvenance, reason) {
      if (readOnly) throw new Error('legacy store is read-only');
      await ensureLoaded();
      const existing = snapshot.memories[id];
      if (!existing) return null;
      const auditEntry: MemoryAuditEntry = {
        memoryId: id,
        previousValue: existing.value,
        previousProvenance: existing.provenance,
        replacedAt: new Date().toISOString(),
        ...(reason !== undefined ? { reason } : {}),
      };
      const now = new Date().toISOString();
      const memory: DurableMemory = {
        id,
        value: newValue,
        provenance: { ...newProvenance, recordedAt: newProvenance.recordedAt || now },
        updatedAt: now,
      };
      snapshot.memories[id] = memory;
      const list = snapshot.audit[id] ?? [];
      list.push(auditEntry);
      snapshot.audit[id] = list;
      await persist();
      return { memory, audit: auditEntry };
    },
    async auditTrail(id) {
      await ensureLoaded();
      return snapshot.audit[id] ?? [];
    },
    async savePlan(plan) {
      if (readOnly) throw new Error('legacy store is read-only');
      await ensureLoaded();
      const now = new Date().toISOString();
      const saved: TaskPlan = {
        ...plan,
        updatedAt: plan.updatedAt || now,
        createdAt: plan.createdAt || now,
      };
      snapshot.plans[plan.id] = saved;
      await persist();
      return saved;
    },
    async loadPlan(id) {
      await ensureLoaded();
      return snapshot.plans[id] ?? null;
    },
    async listPlans() {
      await ensureLoaded();
      return Object.values(snapshot.plans);
    },
    async updateStep(planId, stepId, status) {
      if (readOnly) throw new Error('legacy store is read-only');
      await ensureLoaded();
      const plan = snapshot.plans[planId];
      if (!plan) return null;
      const step = plan.steps.find((s) => s.id === stepId);
      if (!step) return null;
      step.status = status;
      plan.updatedAt = new Date().toISOString();
      snapshot.plans[planId] = plan;
      await persist();
      return plan;
    },
    async reload() {
      snapshot = await readSnapshot(filePath);
      loaded = true;
      return { memories: Object.keys(snapshot.memories).length, plans: Object.keys(snapshot.plans).length };
    },
  };
}
