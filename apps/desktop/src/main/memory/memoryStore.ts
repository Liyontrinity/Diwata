// Unified memory store for DIWATA (AEGIS gap 5).
//
// One store for working, episodic, and semantic memory. Records share a
// single shape and are persisted as one JSONL file per kind plus one index
// file. Writes are atomic (temp file + rename). A corrupt file is quarantined
// (renamed with a .corrupt-<timestamp> suffix) and the store starts clean
// instead of crashing. Caps are named constants.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { withLock } from '../locking/crossProcessLock.js';

export type MemoryKind = 'working' | 'episodic' | 'semantic';

export type MemorySourceType =
  | 'user-statement'
  | 'conversation'
  | 'tool-result'
  | 'file'
  | 'system-inference'
  | 'unknown';

export type MemoryEvidenceStatus = 'supported' | 'unverified' | 'unsupported';

export const MEMORY_WORKING_MAX_COUNT = 100;
export const MEMORY_EPISODIC_MAX_COUNT = 1000;
export const MEMORY_SEMANTIC_MAX_COUNT = 5000;
export const MEMORY_WORKING_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const MEMORY_EPISODIC_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const MEMORY_SEMANTIC_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export interface MemoryRecord {
  id: string;
  kind: MemoryKind;
  content: unknown;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  source: string;
  // provenance (AEGIS)
  sourceId: string;
  sourceType: MemorySourceType;
  originalReference: string | null;
  confidence: number;
  evidenceStatus: MemoryEvidenceStatus;
  retracted: boolean;
  deleted: boolean;
  version: number;
  supersedes: string | null;
}

export interface PutInput {
  id?: string;
  kind: MemoryKind;
  content: unknown;
  tags?: string[];
  expiresAt?: string | null;
  source?: string;
  sourceId?: string;
  sourceType?: MemorySourceType;
  originalReference?: string | null;
  confidence?: number;
  evidenceStatus?: MemoryEvidenceStatus;
  retracted?: boolean;
  deleted?: boolean;
  version?: number;
  supersedes?: string | null;
}

export interface QueryFilter {
  kind?: MemoryKind;
  tags?: string[];
  tagMode?: 'all' | 'any';
}

export interface MemorySearchOptions {
  permissions?: string[];
  includeSuperseded?: boolean;
  includeDeleted?: boolean;
  includeRetracted?: boolean;
  limit?: number;
}

export interface MemoryPermissionDecision {
  allowed: boolean;
  reason?: string;
}

export interface MemorySearchResult {
  record: MemoryRecord;
  provenance: {
    sourceId: string;
    sourceType: MemorySourceType;
    confidence: number;
    evidenceStatus: MemoryEvidenceStatus;
    createdAt: string;
    updatedAt: string;
    originalReference: string | null;
    version: number;
    supersedes: string | null;
  };
  permission: MemoryPermissionDecision;
  confidence: number;
  lifecycle: { retracted: boolean; deleted: boolean; superseded: boolean };
  evidence: { status: MemoryEvidenceStatus; originalReference: string | null; confidence: number };
  score: number;
}

export interface CreateMemoryStoreOptions {
  dir: string;
  now?: () => number;
  lockFile?: string;
}

export interface MemoryStore {
  readonly dir: string;
  readonly lockFile: string;
  put(input: PutInput): Promise<MemoryRecord>;
  get(id: string): Promise<MemoryRecord | null>;
  query(filter?: QueryFilter): Promise<MemoryRecord[]>;
  search(query?: string, options?: MemorySearchOptions): Promise<MemorySearchResult[]>;
  forget(id: string): Promise<boolean>;
  prune(): Promise<{ removed: number }>;
  reload(): Promise<number>;
}

const ALL_KINDS: MemoryKind[] = ['working', 'episodic', 'semantic'];

function kindFile(dir: string, kind: MemoryKind): string {
  return path.join(dir, `${kind}.jsonl`);
}

function indexFile(dir: string): string {
  return path.join(dir, 'index.json');
}

function isKind(v: unknown): v is MemoryKind {
  return v === 'working' || v === 'episodic' || v === 'semantic';
}

function isSourceType(v: unknown): v is MemorySourceType {
  return (
    v === 'user-statement' ||
    v === 'conversation' ||
    v === 'tool-result' ||
    v === 'file' ||
    v === 'system-inference' ||
    v === 'unknown'
  );
}

function isEvidenceStatus(v: unknown): v is MemoryEvidenceStatus {
  return v === 'supported' || v === 'unverified' || v === 'unsupported';
}

// Normalize a parsed JSON object into a MemoryRecord, filling provenance
// defaults for records written before the provenance schema existed. Returns
// null when the object is not a usable memory record.
function parseRecord(v: unknown): MemoryRecord | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== 'string' || !isKind(r.kind)) return null;
  if (typeof r.createdAt !== 'string' || typeof r.updatedAt !== 'string') return null;
  if (!(r.expiresAt === null || typeof r.expiresAt === 'string')) return null;
  if (typeof r.source !== 'string') return null;
  if (!Array.isArray(r.tags) || !r.tags.every((t) => typeof t === 'string')) return null;

  const sourceType: MemorySourceType = isSourceType(r.sourceType) ? r.sourceType : 'unknown';
  const confidence =
    typeof r.confidence === 'number' && Number.isFinite(r.confidence)
      ? Math.max(0, Math.min(1, r.confidence))
      : sourceType === 'unknown'
        ? 0.3
        : 0.5;
  const evidenceStatus: MemoryEvidenceStatus = isEvidenceStatus(r.evidenceStatus)
    ? r.evidenceStatus
    : 'unverified';

  return {
    id: r.id,
    kind: r.kind,
    content: r.content,
    tags: [...r.tags],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    expiresAt: r.expiresAt as string | null,
    source: r.source,
    sourceId: typeof r.sourceId === 'string' && r.sourceId.length > 0 ? r.sourceId : r.source,
    sourceType,
    originalReference: typeof r.originalReference === 'string' ? r.originalReference : null,
    confidence,
    evidenceStatus,
    retracted: r.retracted === true,
    deleted: r.deleted === true,
    version: typeof r.version === 'number' && Number.isFinite(r.version) ? r.version : 1,
    supersedes: typeof r.supersedes === 'string' ? r.supersedes : null,
  };
}

function capFor(kind: MemoryKind): number {
  if (kind === 'working') return MEMORY_WORKING_MAX_COUNT;
  if (kind === 'episodic') return MEMORY_EPISODIC_MAX_COUNT;
  return MEMORY_SEMANTIC_MAX_COUNT;
}

function maxAgeFor(kind: MemoryKind): number {
  if (kind === 'working') return MEMORY_WORKING_MAX_AGE_MS;
  if (kind === 'episodic') return MEMORY_EPISODIC_MAX_AGE_MS;
  return MEMORY_SEMANTIC_MAX_AGE_MS;
}

async function quarantine(filePath: string): Promise<void> {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await fs.rename(filePath, `${filePath}.corrupt-${stamp}`);
  } catch {
    // best effort
  }
}

async function atomicWrite(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  await fs.writeFile(tmp, content, 'utf8');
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

export function createMemoryStore(options: CreateMemoryStoreOptions): MemoryStore {
  const dir = options.dir;
  const now = options.now ?? (() => Date.now());
  const lockFile = options.lockFile ?? path.join(dir, '.memory.lock.db');
  const lockResource = `memory:${dir}`;
  let records: Map<string, MemoryRecord> = new Map();
  let loaded = false;

  async function loadKind(kind: MemoryKind): Promise<MemoryRecord[]> {
    const file = kindFile(dir, kind);
    let text: string;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      await quarantine(file);
      return [];
    }
    const out: MemoryRecord[] = [];
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (const line of lines) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        await quarantine(file);
        return [];
      }
      const rec = parseRecord(parsed);
      if (!rec || rec.kind !== kind) {
        await quarantine(file);
        return [];
      }
      out.push(rec);
    }
    return out;
  }

  async function ensureLoaded(force = false): Promise<void> {
    if (loaded && !force) return;
    records = new Map();
    for (const kind of ALL_KINDS) {
      const list = await loadKind(kind);
      for (const r of list) records.set(r.id, r);
    }
    loaded = true;
  }

  // Every operation runs under the cross-process lock and reloads from disk
  // first, so a write from another process is never lost to a stale cache.
  function withStoreLock<T>(fn: () => Promise<T>): Promise<T> {
    return withLock(lockFile, lockResource, async () => {
      await ensureLoaded(true);
      return fn();
    });
  }

  async function persist(): Promise<void> {
    await fs.mkdir(dir, { recursive: true });
    for (const kind of ALL_KINDS) {
      const lines = [...records.values()]
        .filter((r) => r.kind === kind)
        .map((r) => JSON.stringify(r));
      await atomicWrite(kindFile(dir, kind), lines.length > 0 ? lines.join('\n') + '\n' : '');
    }
    const index = {
      version: 1,
      ids: [...records.keys()],
    };
    await atomicWrite(indexFile(dir), JSON.stringify(index, null, 2));
  }

  function newId(): string {
    return `mem-${Date.now()}-${randomUUID().slice(0, 8)}`;
  }

  return {
    dir,
    lockFile,
    async put(input) {
      return withStoreLock(async () => {
        const t = now();
        const iso = new Date(t).toISOString();
        const id = input.id && input.id.length > 0 ? input.id : newId();
        const existing = records.get(id);
        const record: MemoryRecord = {
          id,
          kind: input.kind,
          content: input.content,
          tags: [...(input.tags ?? [])],
          createdAt: existing ? existing.createdAt : iso,
          updatedAt: iso,
          expiresAt: input.expiresAt === undefined ? (existing?.expiresAt ?? null) : input.expiresAt,
          source: input.source ?? existing?.source ?? '',
          sourceId: input.sourceId ?? existing?.sourceId ?? (input.source ?? existing?.source ?? ''),
          sourceType: input.sourceType ?? existing?.sourceType ?? 'unknown',
          originalReference: input.originalReference === undefined ? (existing?.originalReference ?? null) : input.originalReference,
          confidence: input.confidence === undefined ? (existing?.confidence ?? 0.3) : Math.max(0, Math.min(1, input.confidence)),
          evidenceStatus: input.evidenceStatus ?? existing?.evidenceStatus ?? 'unverified',
          retracted: input.retracted === undefined ? (existing?.retracted ?? false) : input.retracted,
          deleted: input.deleted === undefined ? (existing?.deleted ?? false) : input.deleted,
          version: input.version === undefined ? (existing ? existing.version + 1 : 1) : input.version,
          supersedes: input.supersedes === undefined ? (existing?.supersedes ?? null) : input.supersedes,
        };
        records.set(id, record);
        await persist();
        return record;
      });
    },
    async get(id) {
      return withStoreLock(async () => records.get(id) ?? null);
    },
    async search(query, options) {
      return withStoreLock(async () => {
        const perms = options?.permissions ?? ['read_local_files'];
        const allowed = perms.includes('read_local_files');
        const includeSuperseded = options?.includeSuperseded === true;
        const includeDeleted = options?.includeDeleted === true;
        const includeRetracted = options?.includeRetracted === true;
        const limit = options?.limit ?? 50;

        const supersededIds = new Set<string>();
        for (const r of records.values()) {
          if (r.supersedes) supersededIds.add(r.supersedes);
        }

        const qTokens = (query ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
        const results: MemorySearchResult[] = [];
        const nowMs = now();
        for (const r of records.values()) {
          if (r.deleted && !includeDeleted) continue;
          if (r.retracted && !includeRetracted) continue;
          const isSuperseded = supersededIds.has(r.id);
          if (isSuperseded && !includeSuperseded) continue;

          const permDecision: MemoryPermissionDecision = allowed
            ? { allowed: true }
            : { allowed: false, reason: 'permission_denied' };
          if (!permDecision.allowed) continue;

          const haystack = (typeof r.content === 'string' ? r.content : JSON.stringify(r.content)) + ' ' + r.tags.join(' ');
          const hay = haystack.toLowerCase();
          let relevance = 1;
          if (qTokens.length > 0) {
            const hits = qTokens.filter((t) => hay.includes(t)).length;
            relevance = hits / qTokens.length;
            if (relevance === 0) continue;
          }

          const sourceWeights: Record<MemorySourceType, number> = {
            'user-statement': 1.0,
            file: 0.9,
            'tool-result': 0.85,
            conversation: 0.75,
            'system-inference': 0.4,
            unknown: 0.2,
          };
          const evidenceWeights: Record<MemoryEvidenceStatus, number> = {
            supported: 1.0,
            unverified: 0.7,
            unsupported: 0.3,
          };
          const provenanceWeight = sourceWeights[r.sourceType] * evidenceWeights[r.evidenceStatus];
          const ageMs = Math.max(0, nowMs - new Date(r.updatedAt).getTime());
          const recency = 1 / (1 + ageMs / (30 * 24 * 60 * 60 * 1000));
          const conf = Math.max(0.01, r.confidence);
          const score = relevance * provenanceWeight * conf * recency;

          results.push({
            record: r,
            provenance: {
              sourceId: r.sourceId,
              sourceType: r.sourceType,
              confidence: r.confidence,
              evidenceStatus: r.evidenceStatus,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
              originalReference: r.originalReference,
              version: r.version,
              supersedes: r.supersedes,
            },
            permission: permDecision,
            confidence: r.confidence,
            lifecycle: { retracted: r.retracted, deleted: r.deleted, superseded: isSuperseded },
            evidence: { status: r.evidenceStatus, originalReference: r.originalReference, confidence: r.confidence },
            score,
          });
        }
        results.sort((a, b) => (b.score - a.score) || (a.record.updatedAt < b.record.updatedAt ? 1 : -1));
        return results.slice(0, limit);
      });
    },
    async query(filter) {
      return withStoreLock(async () => {
        const kind = filter?.kind;
        const tags = filter?.tags ?? [];
        const mode = filter?.tagMode ?? 'all';
        const out: MemoryRecord[] = [];
        for (const r of records.values()) {
          if (kind && r.kind !== kind) continue;
          if (tags.length > 0) {
            const has =
              mode === 'all'
                ? tags.every((t) => r.tags.includes(t))
                : tags.some((t) => r.tags.includes(t));
            if (!has) continue;
          }
          out.push(r);
        }
        return out;
      });
    },
    async forget(id) {
      return withStoreLock(async () => {
        if (!records.has(id)) return false;
        records.delete(id);
        await persist();
        return true;
      });
    },
    async prune() {
      return withStoreLock(async () => {
        const t = now();
        const nowIso = new Date(t).toISOString();
        let removed = 0;
        // expired
        for (const [id, r] of [...records.entries()]) {
          if (r.expiresAt && r.expiresAt <= nowIso) {
            records.delete(id);
            removed += 1;
          }
        }
        // age + cap per kind
        for (const kind of ALL_KINDS) {
          const ageMs = maxAgeFor(kind);
          const cutoff = t - ageMs;
          const cutoffIso = new Date(cutoff).toISOString();
          const kindRecords = [...records.values()]
            .filter((r) => r.kind === kind)
            .sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1));
          for (const r of kindRecords) {
            if (r.updatedAt < cutoffIso) {
              records.delete(r.id);
              removed += 1;
            }
          }
          const remaining = [...records.values()].filter((r) => r.kind === kind);
          const cap = capFor(kind);
          if (remaining.length > cap) {
            const sorted = remaining.sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1));
            const excess = sorted.length - cap;
            for (let i = 0; i < excess; i++) {
              records.delete(sorted[i].id);
              removed += 1;
            }
          }
        }
        await persist();
        return { removed };
      });
    },
    async reload() {
      return withStoreLock(async () => {
        loaded = false;
        await ensureLoaded(true);
        return records.size;
      });
    },
  };
}

// Migration from legacy durable memory store JSON format.
export interface MigrateLegacyMemoryOptions {
  legacyFilePath: string;
  store: MemoryStore;
  now?: () => number;
  backupPath?: string;
}

export interface MigrateLegacyMemoryResult {
  migrated: number;
  backedUp: boolean;
  backupPath: string;
  ids: string[];
}

export async function migrateLegacyMemory(
  options: MigrateLegacyMemoryOptions,
): Promise<MigrateLegacyMemoryResult> {
  const { legacyFilePath, store } = options;
  const backupPath = options.backupPath ?? `${legacyFilePath}.backup`;
  const migratedIds: string[] = [];
  let backedUp = false;

  // already migrated?
  try {
    await fs.access(legacyFilePath);
  } catch {
    return { migrated: 0, backedUp: false, backupPath, ids: [] };
  }
  let text: string;
  try {
    text = await fs.readFile(legacyFilePath, 'utf8');
  } catch {
    return { migrated: 0, backedUp: false, backupPath, ids: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // corrupt legacy file: quarantine and skip
    await quarantine(legacyFilePath);
    return { migrated: 0, backedUp: false, backupPath, ids: [] };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    await quarantine(legacyFilePath);
    return { migrated: 0, backedUp: false, backupPath, ids: [] };
  }
  const obj = parsed as Record<string, unknown>;

  // Backup before writing (once).
  try {
    await fs.access(backupPath);
  } catch {
    try {
      await fs.copyFile(legacyFilePath, backupPath);
      backedUp = true;
    } catch {
      // ignore
    }
  }

  const rawMemories = obj.memories;
  let migrated = 0;
  if (rawMemories && typeof rawMemories === 'object' && !Array.isArray(rawMemories)) {
    for (const [key, val] of Object.entries(rawMemories as Record<string, unknown>)) {
      const m = val as Record<string, unknown>;
      if (!m || typeof m !== 'object') continue;
      const provenance = (m.provenance && typeof m.provenance === 'object' ? m.provenance : {}) as Record<string, unknown>;
      const source = typeof provenance.source === 'string' ? provenance.source : 'legacy';
      const confidence =
        typeof provenance.confidence === 'number' && Number.isFinite(provenance.confidence)
          ? provenance.confidence
          : 0.5;
      const recordedAt =
        typeof provenance.recordedAt === 'string' ? provenance.recordedAt : new Date().toISOString();
      await store.put({
        id: key,
        kind: 'semantic',
        content: m.value,
        tags: [source],
        source,
        sourceId: source,
        sourceType: 'unknown',
        originalReference: null,
        confidence,
        evidenceStatus: 'unverified',
        expiresAt: null,
      });
      migrated += 1;
      migratedIds.push(key);
    }
  }

  // Migrate audit trail entries as separate records.
  const rawAudit = obj.audit;
  if (rawAudit && typeof rawAudit === 'object' && !Array.isArray(rawAudit)) {
    for (const [key, val] of Object.entries(rawAudit as Record<string, unknown>)) {
      if (!Array.isArray(val)) continue;
      for (let i = 0; i < val.length; i++) {
        const e = val[i] as Record<string, unknown>;
        if (!e || typeof e !== 'object') continue;
        const auditId = `${key}:audit:${i}`;
        await store.put({
          id: auditId,
          kind: 'semantic',
          content: { type: 'audit', memoryId: key, entry: e },
          tags: ['audit', key],
          source: 'legacy',
          sourceType: 'unknown',
          confidence: 0.5,
          evidenceStatus: 'unverified',
        });
        migratedIds.push(auditId);
      }
    }
  }

  // Migrate task plans.
  const rawPlans = obj.plans;
  if (rawPlans && typeof rawPlans === 'object' && !Array.isArray(rawPlans)) {
    for (const [key, val] of Object.entries(rawPlans as Record<string, unknown>)) {
      const p = val as Record<string, unknown>;
      if (!p || typeof p !== 'object') continue;
      const planId = `plan:${key}`;
      await store.put({
        id: planId,
        kind: 'semantic',
        content: { type: 'plan', plan: p },
        tags: ['plan', key],
        source: 'legacy',
        sourceType: 'unknown',
        confidence: 0.5,
        evidenceStatus: 'unverified',
      });
      migratedIds.push(planId);
    }
  }

  // rename legacy file
  try {
    await fs.rename(legacyFilePath, `${legacyFilePath}.migrated`);
  } catch {
    // ignore
  }
  return { migrated, backedUp, backupPath, ids: migratedIds };
}

export async function rollbackLegacyMemoryMigration(options: {
  legacyFilePath: string;
  backupPath?: string;
}): Promise<void> {
  const backupPath = options.backupPath ?? `${options.legacyFilePath}.backup`;
  const migratedPath = `${options.legacyFilePath}.migrated`;
  try {
    await fs.access(migratedPath);
    await fs.rename(migratedPath, options.legacyFilePath);
  } catch {
    // if no migrated file, try backup
  }
  try {
    await fs.access(backupPath);
    await fs.copyFile(backupPath, options.legacyFilePath);
  } catch {
    // ignore
  }
}

// Migration from legacy ghost KV store (per-instance JSON files).
export interface MigrateGhostKvOptions {
  rootDir: string;
  store: MemoryStore;
  now?: () => number;
  backupDir?: string;
}

export interface MigrateGhostKvResult {
  migrated: number;
  quarantined: string[];
  backedUp: boolean;
  backupDir: string;
  ids: string[];
}

export async function migrateGhostKv(
  options: MigrateGhostKvOptions,
): Promise<MigrateGhostKvResult> {
  const { rootDir, store } = options;
  const backupDir = options.backupDir ?? `${rootDir}.backup`;
  const quarantined: string[] = [];
  const ids: string[] = [];
  let migrated = 0;
  let backedUp = false;

  // already migrated?
  try {
    await fs.access(rootDir);
  } catch {
    return { migrated: 0, quarantined, backedUp: false, backupDir, ids };
  }

  // backup dir once
  try {
    await fs.access(backupDir);
  } catch {
    try {
      await fs.cp(rootDir, backupDir, { recursive: true });
      backedUp = true;
    } catch {
      // ignore
    }
  }

  let entries: string[] = [];
  try {
    entries = await fs.readdir(rootDir);
  } catch {
    return { migrated: 0, quarantined, backedUp, backupDir, ids };
  }

  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    const instanceKey = name.slice(0, -'.json'.length);
    const file = path.join(rootDir, name);
    let text: string;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      await quarantine(file);
      quarantined.push(name);
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      await quarantine(file);
      quarantined.push(name);
      continue;
    }
    const value = parsed as Record<string, unknown>;
    const id = `ghost-kv:${instanceKey}`;
    await store.put({
      id,
      kind: 'semantic',
      content: value,
      tags: ['ghost-kv', instanceKey],
      source: 'ghost-kv',
      sourceId: instanceKey,
      sourceType: 'unknown',
      originalReference: file,
      confidence: 0.5,
      evidenceStatus: 'unverified',
    });
    migrated += 1;
    ids.push(id);
  }

  // rename root dir
  try {
    await fs.rename(rootDir, `${rootDir}.migrated`);
  } catch {
    // ignore
  }
  return { migrated, quarantined, backedUp, backupDir, ids };
}

export async function rollbackGhostKvMigration(options: {
  rootDir: string;
  backupDir?: string;
}): Promise<void> {
  const backupDir = options.backupDir ?? `${options.rootDir}.backup`;
  const migratedPath = `${options.rootDir}.migrated`;
  try {
    await fs.access(migratedPath);
    await fs.rename(migratedPath, options.rootDir);
  } catch {
    // ignore
  }
  try {
    await fs.access(backupDir);
    await fs.cp(backupDir, options.rootDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

// Provenance schema migration for the unified memory store (AEGIS).
//
// Adds the provenance fields to records written before the schema existed.
// Safe, idempotent, restartable: a backup is created once, records already
// carrying sourceType are left untouched, and rollback restores from backup.

export interface MigrateProvenanceOptions {
  dir: string;
  backupDir?: string;
  now?: () => number;
}

export interface MigrateProvenanceResult {
  migrated: number;
  backedUp: boolean;
  backupDir: string;
}

const PROVENANCE_BACKUP_SUFFIX = '.pre-provenance';

export async function migrateProvenance(
  options: MigrateProvenanceOptions,
): Promise<MigrateProvenanceResult> {
  const dir = options.dir;
  const backupDir = options.backupDir ?? `${dir}${PROVENANCE_BACKUP_SUFFIX}`;
  let migrated = 0;
  let backedUp = false;

  await fs.mkdir(dir, { recursive: true });

  // Create backup once (do not overwrite an existing backup).
  let needBackup = false;
  for (const kind of ALL_KINDS) {
    try {
      await fs.access(kindFile(dir, kind));
      needBackup = true;
      break;
    } catch {
      // no file
    }
  }
  try {
    await fs.access(indexFile(dir));
    needBackup = true;
  } catch {
    // no index
  }

  if (needBackup) {
    try {
      await fs.access(backupDir);
    } catch {
      await fs.mkdir(backupDir, { recursive: true });
      for (const kind of ALL_KINDS) {
        try {
          await fs.copyFile(kindFile(dir, kind), path.join(backupDir, `${kind}.jsonl`));
        } catch {
          // ignore missing
        }
      }
      try {
        await fs.copyFile(indexFile(dir), path.join(backupDir, 'index.json'));
      } catch {
        // ignore
      }
      backedUp = true;
    }
  }

  for (const kind of ALL_KINDS) {
    const file = kindFile(dir, kind);
    let text: string;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const out: string[] = [];
    for (const line of lines) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        // leave corrupt lines untouched (quarantine handled by store)
        out.push(line);
        continue;
      }
      const rec = parseRecord(parsed);
      if (!rec) {
        out.push(line);
        continue;
      }
      // Already migrated if sourceType present in original
      const raw = parsed as Record<string, unknown>;
      const wasMigrated = isSourceType(raw.sourceType);
      if (!wasMigrated) migrated += 1;
      out.push(JSON.stringify(rec));
    }
    await atomicWrite(file, out.length > 0 ? out.join('\n') + '\n' : '');
  }

  // Rebuild index to match
  try {
    const allIds: string[] = [];
    for (const kind of ALL_KINDS) {
      const file = kindFile(dir, kind);
      let text = '';
      try {
        text = await fs.readFile(file, 'utf8');
      } catch {
        continue;
      }
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const r = JSON.parse(line) as { id?: string };
          if (typeof r.id === 'string') allIds.push(r.id);
        } catch {
          // ignore
        }
      }
    }
    await atomicWrite(indexFile(dir), JSON.stringify({ version: 1, ids: allIds }, null, 2));
  } catch {
    // ignore
  }

  return { migrated, backedUp, backupDir };
}

export async function rollbackProvenanceMigration(options: MigrateProvenanceOptions): Promise<void> {
  const dir = options.dir;
  const backupDir = options.backupDir ?? `${dir}${PROVENANCE_BACKUP_SUFFIX}`;
  for (const kind of ALL_KINDS) {
    try {
      await fs.copyFile(path.join(backupDir, `${kind}.jsonl`), kindFile(dir, kind));
    } catch {
      // ignore
    }
  }
  try {
    await fs.copyFile(path.join(backupDir, 'index.json'), indexFile(dir));
  } catch {
    // ignore
  }
}
