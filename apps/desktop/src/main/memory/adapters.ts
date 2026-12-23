// Thin adapters over the unified memory store (AEGIS gap 5).
//
// Existing callers can keep their APIs while storage goes through the new
// unified store. Adapters do not delete or change the original modules'
// public exports.

import type { MemoryStore, MemoryRecord, MemoryKind } from './memoryStore.js';

export interface KeyValueAdapter {
  get(key: string): Promise<unknown | null>;
  set(key: string, value: unknown, opts?: { tags?: string[]; source?: string; expiresAt?: string | null }): Promise<void>;
  delete(key: string): Promise<boolean>;
}

export function createKeyValueAdapter(store: MemoryStore, kind: MemoryKind = 'semantic'): KeyValueAdapter {
  return {
    async get(key) {
      const rec = await store.get(key);
      if (!rec || rec.kind !== kind) return null;
      return rec.content;
    },
    async set(key, value, opts) {
      await store.put({
        id: key,
        kind,
        content: value,
        tags: opts?.tags ?? [],
        source: opts?.source ?? 'adapter',
        expiresAt: opts?.expiresAt ?? null,
      });
    },
    async delete(key) {
      const rec = await store.get(key);
      if (!rec || rec.kind !== kind) return false;
      return store.forget(key);
    },
  };
}

export function recordToAdapterValue(record: MemoryRecord): unknown {
  return record.content;
}
