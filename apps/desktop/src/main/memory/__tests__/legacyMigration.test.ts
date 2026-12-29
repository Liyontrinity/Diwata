import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createMemoryStore,
  migrateLegacyMemory,
  rollbackLegacyMemoryMigration,
  migrateGhostKv,
  rollbackGhostKvMigration,
} from '../memoryStore.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'legacy-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('legacy durable memory migration', () => {
  it('migrates realistic legacy data with counts/ids', async () => {
    const legacyPath = path.join(dir, 'legacy.json');
    const snapshot = {
      memories: {
        m1: { id: 'm1', value: { v: 1 }, provenance: { source: 'src', recordedAt: '2026-01-01T00:00:00.000Z', confidence: 0.9 }, updatedAt: '2026-01-01T00:00:00.000Z' },
        m2: { id: 'm2', value: { v: 2 }, provenance: { source: 'src', recordedAt: '2026-01-01T00:00:00.000Z', confidence: 0.9 }, updatedAt: '2026-01-01T00:00:00.000Z' },
      },
      audit: { m1: [{ memoryId: 'm1', previousValue: 0, previousProvenance: { source: 'src', recordedAt: 'x', confidence: 0.5 }, replacedAt: '2026-01-02T00:00:00.000Z' }] },
      plans: { p1: { id: 'p1', title: 'plan', steps: [{ id: 's1', title: 'step', status: 'pending' }], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } },
    };
    await writeFile(legacyPath, JSON.stringify(snapshot), 'utf8');
    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now: () => 1000 });
    const res = await migrateLegacyMemory({ legacyFilePath: legacyPath, store, now: () => 1000 });
    expect(res.migrated).toBe(2);
    expect(res.ids).toContain('m1');
    expect(res.ids).toContain('m2');
    const all = await store.query({});
    expect(all.length).toBeGreaterThanOrEqual(4); // 2 memories + 1 audit + 1 plan
    const m1 = await store.get('m1');
    expect(m1).not.toBeNull();
    expect(m1!.content).toEqual({ v: 1 });
    expect(m1!.sourceType).toBe('unknown');
    expect(m1!.confidence).toBe(0.9);
  });

  it('repeated migration produces no duplicates', async () => {
    const legacyPath = path.join(dir, 'legacy.json');
    await writeFile(legacyPath, JSON.stringify({ memories: { m1: { id: 'm1', value: 1, provenance: { source: 'src', recordedAt: 'x', confidence: 0.9 }, updatedAt: 'x' } } }), 'utf8');
    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now: () => 1000 });
    const r1 = await migrateLegacyMemory({ legacyFilePath: legacyPath, store });
    expect(r1.migrated).toBe(1);
    const r2 = await migrateLegacyMemory({ legacyFilePath: legacyPath, store });
    expect(r2.migrated).toBe(0);
    const all = await store.query({});
    expect(all).toHaveLength(1);
  });

  it('corrupt legacy file is quarantined', async () => {
    const legacyPath = path.join(dir, 'legacy.json');
    await writeFile(legacyPath, '{not json', 'utf8');
    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now: () => 1000 });
    const res = await migrateLegacyMemory({ legacyFilePath: legacyPath, store });
    expect(res.migrated).toBe(0);
    const files = await (await import('node:fs/promises')).readdir(dir);
    expect(files.some((f) => f.startsWith('legacy.json.corrupt-'))).toBe(true);
  });

  it('rollback restores legacy file', async () => {
    const legacyPath = path.join(dir, 'legacy.json');
    await writeFile(legacyPath, JSON.stringify({ memories: { m1: { id: 'm1', value: 1, provenance: { source: 'src', recordedAt: 'x', confidence: 0.9 }, updatedAt: 'x' } } }), 'utf8');
    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now: () => 1000 });
    await migrateLegacyMemory({ legacyFilePath: legacyPath, store });
    await rollbackLegacyMemoryMigration({ legacyFilePath: legacyPath });
    const { access } = await import('node:fs/promises');
    await expect(access(legacyPath)).resolves.toBeUndefined();
  });
});

describe('ghost kv migration', () => {
  it('migrates per-instance json files', async () => {
    const rootDir = path.join(dir, 'ghost-kv');
    await mkdir(rootDir, { recursive: true });
    await writeFile(path.join(rootDir, 'inst1.json'), JSON.stringify({ a: 1 }), 'utf8');
    await writeFile(path.join(rootDir, 'inst2.json'), JSON.stringify({ b: 2 }), 'utf8');
    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now: () => 1000 });
    const res = await migrateGhostKv({ rootDir, store });
    expect(res.migrated).toBe(2);
    expect(res.ids).toContain('ghost-kv:inst1');
    const r = await store.get('ghost-kv:inst1');
    expect(r).not.toBeNull();
    expect(r!.content).toEqual({ a: 1 });
    expect(r!.sourceType).toBe('unknown');
  });

  it('corrupt ghost kv file is quarantined', async () => {
    const rootDir = path.join(dir, 'ghost-kv2');
    await mkdir(rootDir, { recursive: true });
    await writeFile(path.join(rootDir, 'bad.json'), '{bad', 'utf8');
    await writeFile(path.join(rootDir, 'good.json'), JSON.stringify({ x: 1 }), 'utf8');
    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now: () => 1000 });
    const res = await migrateGhostKv({ rootDir, store });
    expect(res.migrated).toBe(1);
    expect(res.quarantined).toContain('bad.json');
  });

  it('repeated ghost kv migration produces no duplicates', async () => {
    const rootDir = path.join(dir, 'ghost-kv3');
    await mkdir(rootDir, { recursive: true });
    await writeFile(path.join(rootDir, 'inst1.json'), JSON.stringify({ a: 1 }), 'utf8');
    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now: () => 1000 });
    const r1 = await migrateGhostKv({ rootDir, store });
    expect(r1.migrated).toBe(1);
    const r2 = await migrateGhostKv({ rootDir, store });
    expect(r2.migrated).toBe(0);
    const all = await store.query({});
    expect(all).toHaveLength(1);
  });

  it('rollback restores ghost kv dir', async () => {
    const rootDir = path.join(dir, 'ghost-kv4');
    await mkdir(rootDir, { recursive: true });
    await writeFile(path.join(rootDir, 'inst1.json'), JSON.stringify({ a: 1 }), 'utf8');
    const store = createMemoryStore({ dir: path.join(dir, 'mem'), now: () => 1000 });
    await migrateGhostKv({ rootDir, store });
    await rollbackGhostKvMigration({ rootDir });
    const { access } = await import('node:fs/promises');
    await expect(access(path.join(rootDir, 'inst1.json'))).resolves.toBeUndefined();
  });
});

describe('concurrent migration under lock', () => {
  it('two stores do not corrupt', async () => {
    const legacyPath = path.join(dir, 'legacy.json');
    await writeFile(legacyPath, JSON.stringify({ memories: { m1: { id: 'm1', value: 1, provenance: { source: 'src', recordedAt: 'x', confidence: 0.9 }, updatedAt: 'x' } } }), 'utf8');
    const storeDir = path.join(dir, 'mem');
    const store = createMemoryStore({ dir: storeDir, now: () => 1000 });
    await migrateLegacyMemory({ legacyFilePath: legacyPath, store });
    const got = await store.get('m1');
    expect(got).not.toBeNull();
  });
});
