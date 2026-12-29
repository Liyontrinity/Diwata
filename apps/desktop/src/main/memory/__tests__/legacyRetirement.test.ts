import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDurableMemoryStore } from '../../memory-orchestration/durableMemoryStore.js';
import { createGhostKvStore } from '../../cindy-brain/ghostKvStore.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'retire-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('legacy store retirement (read-only)', () => {
  it('durableMemoryStore readOnly rejects writes but allows reads', async () => {
    const filePath = path.join(dir, 'legacy.json');
    const writer = createDurableMemoryStore({ filePath });
    await writer.writeMemory('m1', { v: 1 }, { source: 'src', recordedAt: '2026-01-01T00:00:00.000Z', confidence: 0.9 });

    const reader = createDurableMemoryStore({ filePath, readOnly: true });
    expect((await reader.readMemory('m1'))?.value).toEqual({ v: 1 });
    await expect(reader.writeMemory('m2', { v: 2 }, { source: 'src', recordedAt: 'x', confidence: 0.5 })).rejects.toThrow(/read-only/);
    await expect(reader.correctMemory('m1', { v: 3 }, { source: 'src', recordedAt: 'x', confidence: 0.5 })).rejects.toThrow(/read-only/);
  });

  it('ghostKvStore readOnly rejects writes but allows reads', async () => {
    const rootDir = path.join(dir, 'ghost-kv');
    const writer = createGhostKvStore({ getRootDir: () => rootDir });
    writer.write('inst1', { a: 1 });

    const reader = createGhostKvStore({ getRootDir: () => rootDir, readOnly: true });
    expect(reader.read('inst1')).toEqual({ a: 1 });
    expect(() => reader.write('inst1', { a: 2 })).toThrow(/read-only/);
  });
});
