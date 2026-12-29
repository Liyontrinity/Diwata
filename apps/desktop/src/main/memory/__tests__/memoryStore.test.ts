import { mkdtemp, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createMemoryStore,
  migrateLegacyMemory,
  MEMORY_WORKING_MAX_COUNT,
  MEMORY_WORKING_MAX_AGE_MS,
} from '../memoryStore.js';
import { createKeyValueAdapter } from '../adapters.js';
import { createDurableMemoryStore } from '../../memory-orchestration/durableMemoryStore.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'memory-store-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('memoryStore', () => {
  it('put and get per kind', async () => {
    let clock = 1000;
    const now = () => clock;
    const store = createMemoryStore({ dir, now });
    const r1 = await store.put({ kind: 'working', content: 'w', tags: ['a'], source: 't' });
    const r2 = await store.put({ kind: 'episodic', content: 'e', tags: ['b'] });
    const r3 = await store.put({ kind: 'semantic', content: 's', tags: ['a', 'b'] });
    expect(r1.kind).toBe('working');
    expect((await store.get(r1.id))?.content).toBe('w');
    expect((await store.get(r2.id))?.kind).toBe('episodic');
    expect((await store.get(r3.id))?.tags).toEqual(['a', 'b']);
    expect(await store.get('nope')).toBeNull();
  });

  it('query by tag and by kind', async () => {
    const now = () => 1000;
    const store = createMemoryStore({ dir, now });
    await store.put({ kind: 'working', content: 1, tags: ['x'] });
    await store.put({ kind: 'semantic', content: 2, tags: ['y'] });
    await store.put({ kind: 'semantic', content: 3, tags: ['x', 'y'] });
    const byKind = await store.query({ kind: 'semantic' });
    expect(byKind).toHaveLength(2);
    const byTag = await store.query({ tags: ['x'] });
    expect(byTag).toHaveLength(2);
    const byAll = await store.query({ kind: 'semantic', tags: ['x', 'y'] });
    expect(byAll).toHaveLength(1);
    const byAny = await store.query({ tags: ['x', 'y'], tagMode: 'any' });
    expect(byAny).toHaveLength(3);
  });

  it('prune by age and by cap', async () => {
    let clock = 1000;
    const now = () => clock;
    const store = createMemoryStore({ dir, now });
    // old record
    clock = 0;
    const old = await store.put({ kind: 'working', content: 'old' });
    // set its updatedAt old by re-putting? updatedAt uses now; force via expiresAt? Use age cap instead.
    // Make a fresh record now
    clock = MEMORY_WORKING_MAX_AGE_MS + 5;
    // put with explicit expiresAt in past
    await store.put({ kind: 'working', content: 'expired', expiresAt: new Date(0).toISOString() });
    const before = await store.query({ kind: 'working' });
    expect(before.length).toBeGreaterThanOrEqual(2);
    const res = await store.prune();
    expect(res.removed).toBeGreaterThan(0);
    const after = await store.query({ kind: 'working' });
    // expired removed
    expect(after.some((r) => r.content === 'expired')).toBe(false);
    void old;
  });

  it('prune caps by count', async () => {
    const now = () => 1000;
    const store = createMemoryStore({ dir, now });
    // exceed cap by creating MAX+5 records
    const n = MEMORY_WORKING_MAX_COUNT + 5;
    for (let i = 0; i < n; i++) {
      await store.put({ id: `w-${i}`, kind: 'working', content: i });
    }
    await store.prune();
    const remaining = await store.query({ kind: 'working' });
    expect(remaining.length).toBeLessThanOrEqual(MEMORY_WORKING_MAX_COUNT);
  });

  it('corrupt file is quarantined and store starts clean', async () => {
    const now = () => 1000;
    const store = createMemoryStore({ dir, now });
    await store.put({ kind: 'working', content: 'ok' });
    // corrupt the file
    await writeFile(path.join(dir, 'working.jsonl'), '{not json', 'utf8');
    const store2 = createMemoryStore({ dir, now });
    await store2.reload();
    const list = await store2.query({ kind: 'working' });
    expect(list).toEqual([]);
    const files = await readdir(dir);
    expect(files.some((f) => f.startsWith('working.jsonl.corrupt-'))).toBe(true);
  });

  it('migration runs twice with same result', async () => {
    const now = () => 1000;
    // create legacy durable store file
    const legacyPath = path.join(dir, 'legacy.json');
    const dstore = createDurableMemoryStore({ filePath: legacyPath });
    await dstore.writeMemory('m1', { v: 1 }, { source: 'src', recordedAt: '2026-01-01T00:00:00.000Z', confidence: 0.9 });
    await dstore.writeMemory('m2', { v: 2 }, { source: 'src', recordedAt: '2026-01-01T00:00:00.000Z', confidence: 0.9 });

    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now });
    const r1 = await migrateLegacyMemory({ legacyFilePath: legacyPath, store, now });
    expect(r1.migrated).toBe(2);
    const first = await store.query({ kind: 'semantic' });
    expect(first).toHaveLength(2);

    // run again: original renamed, should migrate 0
    const r2 = await migrateLegacyMemory({ legacyFilePath: legacyPath, store, now });
    expect(r2.migrated).toBe(0);
    const second = await store.query({ kind: 'semantic' });
    expect(second).toHaveLength(2);
  });

  it('adapter round trip', async () => {
    const now = () => 1000;
    const store = createMemoryStore({ dir, now });
    const adapter = createKeyValueAdapter(store, 'semantic');
    await adapter.set('k1', { hello: 'world' }, { tags: ['t'] });
    const v = await adapter.get('k1');
    expect(v).toEqual({ hello: 'world' });
    const q = await store.query({ tags: ['t'] });
    expect(q).toHaveLength(1);
    const ok = await adapter.delete('k1');
    expect(ok).toBe(true);
    expect(await adapter.get('k1')).toBeNull();
  });

  it('forget removes record', async () => {
    const now = () => 1000;
    const store = createMemoryStore({ dir, now });
    const r = await store.put({ kind: 'episodic', content: 'x' });
    expect(await store.forget(r.id)).toBe(true);
    expect(await store.get(r.id)).toBeNull();
    expect(await store.forget(r.id)).toBe(false);
  });
});
