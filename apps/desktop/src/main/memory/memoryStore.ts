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
}

export interface PutInput {
  id?: string;
  kind: MemoryKind;
  content: unknown;
  tags?: string[];
  expiresAt?: string | null;
  source?: string;
}

export interface QueryFilter {
  kind?: MemoryKind;
  tags?: string[];
  tagMode?: 'all' | 'any';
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

function isRecord(v: unknown): v is MemoryRecord {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    isKind(r.kind) &&
    typeof r.createdAt === 'string' &&
    typeof r.updatedAt === 'string' &&
    (r.expiresAt === null || typeof r.expiresAt === 'string') &&
    typeof r.source === 'string' &&
    Array.isArray(r.tags) &&
    r.tags.every((t) => typeof t === 'string')
  );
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
      if (!isRecord(parsed) || parsed.kind !== kind) {
        await quarantine(file);
        return [];
      }
      out.push(parsed);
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
        };
        records.set(id, record);
        await persist();
        return record;
      });
    },
    async get(id) {
      return withStoreLock(async () => records.get(id) ?? null);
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
}

export async function migrateLegacyMemory(options: MigrateLegacyMemoryOptions): Promise<{ migrated: number }> {
  const { legacyFilePath, store } = options;
  // already migrated?
  try {
    await fs.access(legacyFilePath);
  } catch {
    // file missing (possibly already migrated)
    return { migrated: 0 };
  }
  let text: string;
  try {
    text = await fs.readFile(legacyFilePath, 'utf8');
  } catch {
    return { migrated: 0 };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // corrupt legacy file: quarantine and skip
    await quarantine(legacyFilePath);
    return { migrated: 0 };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    await quarantine(legacyFilePath);
    return { migrated: 0 };
  }
  const obj = parsed as Record<string, unknown>;
  const rawMemories = obj.memories;
  let migrated = 0;
  if (rawMemories && typeof rawMemories === 'object' && !Array.isArray(rawMemories)) {
    for (const [key, val] of Object.entries(rawMemories as Record<string, unknown>)) {
      const m = val as Record<string, unknown>;
      if (!m || typeof m !== 'object') continue;
      const provenance = (m.provenance && typeof m.provenance === 'object' ? m.provenance : {}) as Record<string, unknown>;
      const record = await store.put({
        id: key,
        kind: 'semantic',
        content: m.value,
        tags: typeof provenance.source === 'string' ? [provenance.source] : [],
        source: typeof provenance.source === 'string' ? provenance.source : 'legacy',
        expiresAt: null,
      });
      // preserve createdAt if available
      if (typeof m.updatedAt === 'string') {
        // re-put not needed; direct mutation not exposed; accept updatedAt=now
      }
      migrated += 1;
      void record;
    }
  }
  // rename legacy file
  try {
    await fs.rename(legacyFilePath, `${legacyFilePath}.migrated`);
  } catch {
    // ignore
  }
  return { migrated };
}
