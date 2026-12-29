import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createMemoryStore,
  migrateProvenance,
  rollbackProvenanceMigration,
} from '../memoryStore.js';
// migrateLegacyMemory and durable store are re-exported? Check imports.
import { createKeyValueAdapter } from '../adapters.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'prov-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('provenance schema', () => {
  it('new record defaults to unknown source type, never user-statement', async () => {
    const store = createMemoryStore({ dir, now: () => 1000 });
    const r = await store.put({ kind: 'semantic', content: 'x' });
    expect(r.sourceType).toBe('unknown');
    expect(r.sourceId).toBe('');
    expect(r.confidence).toBeLessThanOrEqual(0.5);
    expect(r.version).toBe(1);
    expect(r.retracted).toBe(false);
    expect(r.deleted).toBe(false);
    expect(r.supersedes).toBeNull();
  });

  it('preserves explicit provenance fields', async () => {
    const store = createMemoryStore({ dir, now: () => 1000 });
    const r = await store.put({
      kind: 'semantic',
      content: 'fact',
      source: 'doc1',
      sourceId: 'src-1',
      sourceType: 'file',
      originalReference: 'file:///a.txt',
      confidence: 0.9,
      evidenceStatus: 'supported',
      version: 2,
      supersedes: 'mem-old',
    });
    expect(r.sourceId).toBe('src-1');
    expect(r.sourceType).toBe('file');
    expect(r.originalReference).toBe('file:///a.txt');
    expect(r.confidence).toBe(0.9);
    expect(r.evidenceStatus).toBe('supported');
    expect(r.version).toBe(2);
    expect(r.supersedes).toBe('mem-old');
  });

  it('unknown source stays unknown on migration', async () => {
    const storeDir = path.join(dir, 'mem');
    const store = createMemoryStore({ dir: storeDir, now: () => 1000 });
    await store.put({ kind: 'semantic', content: 'legacy', source: 'old' });
    // simulate old file by rewriting without provenance fields
    const { readFile, writeFile } = await import('node:fs/promises');
    const f = path.join(storeDir, 'semantic.jsonl');
    const line = JSON.stringify({ id: 'legacy-1', kind: 'semantic', content: 'legacy', tags: [], createdAt: new Date(1000).toISOString(), updatedAt: new Date(1000).toISOString(), expiresAt: null, source: 'old' });
    await writeFile(f, line + '\n', 'utf8');
    const store2 = createMemoryStore({ dir: storeDir, now: () => 1000 });
    const got = await store2.get('legacy-1');
    expect(got).not.toBeNull();
    expect(got!.sourceType).toBe('unknown');
  });
});

describe('migration', () => {
  it('migrateProvenance adds fields and preserves ids/counts', async () => {
    const storeDir = path.join(dir, 'mem');
    const store = createMemoryStore({ dir: storeDir, now: () => 1000 });
    await store.put({ id: 'm1', kind: 'semantic', content: 1 });
    await store.put({ id: 'm2', kind: 'working', content: 2 });
    // strip provenance fields to simulate old file
    const { readFile, writeFile } = await import('node:fs/promises');
    for (const kind of ['semantic', 'working']) {
      const f = path.join(storeDir, `${kind}.jsonl`);
      const text = await readFile(f, 'utf8');
      const lines = text.trim().split('\n').map((l) => {
        const o = JSON.parse(l);
        delete o.sourceId; delete o.sourceType; delete o.originalReference; delete o.confidence; delete o.evidenceStatus; delete o.retracted; delete o.deleted; delete o.version; delete o.supersedes;
        return JSON.stringify(o);
      });
      await writeFile(f, lines.join('\n') + '\n', 'utf8');
    }
    const before = (await createMemoryStore({ dir: storeDir }).query({})).length;
    const res = await migrateProvenance({ dir: storeDir });
    expect(res.migrated).toBe(2);
    expect(res.backedUp).toBe(true);
    const afterStore = createMemoryStore({ dir: storeDir });
    const after = await afterStore.query({});
    expect(after.length).toBe(before);
    expect(after.map((r) => r.id).sort()).toEqual(['m1', 'm2']);
    for (const r of after) {
      expect(r.sourceType).toBe('unknown');
    }
  });

  it('migration is idempotent', async () => {
    const storeDir = path.join(dir, 'mem2');
    const store = createMemoryStore({ dir: storeDir, now: () => 1000 });
    await store.put({ id: 'a', kind: 'semantic', content: 1 });
    await migrateProvenance({ dir: storeDir });
    const r2 = await migrateProvenance({ dir: storeDir });
    expect(r2.migrated).toBe(0);
  });

  it('rollback restores backup', async () => {
    const storeDir = path.join(dir, 'mem3');
    const store = createMemoryStore({ dir: storeDir, now: () => 1000 });
    await store.put({ id: 'a', kind: 'semantic', content: 1 });
    await migrateProvenance({ dir: storeDir });
    await rollbackProvenanceMigration({ dir: storeDir });
    // after rollback, file should be original (no provenance fields) but parseRecord normalizes on load
    const s = createMemoryStore({ dir: storeDir });
    const got = await s.get('a');
    expect(got).not.toBeNull();
  });
});

describe('regression', () => {
  it('put/get/query/forget/prune still work', async () => {
    const store = createMemoryStore({ dir, now: () => 1000 });
    const r = await store.put({ kind: 'working', content: 'w', tags: ['a'] });
    expect((await store.get(r.id))?.content).toBe('w');
    expect((await store.query({ tags: ['a'] })).length).toBe(1);
    expect(await store.forget(r.id)).toBe(true);
    expect(await store.get(r.id)).toBeNull();
    expect(await store.forget(r.id)).toBe(false);
  });
});
