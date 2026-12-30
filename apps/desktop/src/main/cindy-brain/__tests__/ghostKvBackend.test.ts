import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGhostKvBackend } from '../ghostKvBackend.js';

describe('ghostKvBackend', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkb-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('missing key returns undefined', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    expect(await s.get('ghost-a')).toBeUndefined();
    expect(await s.read('ghost-a')).toEqual({});
  });

  it('empty object value round-trips', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await s.set('ghost-a', {});
    expect(await s.get('ghost-a')).toEqual({});
  });

  it('overwrite replaces value', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await s.set('ghost-a', { x: 1 });
    await s.set('ghost-a', { x: 2, y: 3 });
    expect(await s.get('ghost-a')).toEqual({ x: 2, y: 3 });
  });

  it('delete missing key resolves', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await expect(s.delete('ghost-a')).resolves.toBeUndefined();
    expect(await s.get('ghost-a')).toBeUndefined();
  });

  it('delete removes key', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await s.set('ghost-a', { x: 1 });
    await s.delete('ghost-a');
    expect(await s.get('ghost-a')).toBeUndefined();
  });

  it('malformed record on disk throws on get', async () => {
    fs.writeFileSync(path.join(dir, 'ghost-a.json'), '{not json', 'utf8');
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await expect(s.get('ghost-a')).rejects.toThrow();
  });

  it('malformed value (non-object) rejected by set', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await expect(s.set('ghost-a', 42 as unknown as Record<string, unknown>)).rejects.toThrow();
  });

  it('invalid ghost id rejected', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await expect(s.set('../evil', { x: 1 })).rejects.toThrow();
    expect(await s.get('../evil')).toBeUndefined();
  });

  it('concurrent writes to different keys lose no value', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await Promise.all([
      s.set('ghost-a', { v: 'a' }),
      s.set('ghost-b', { v: 'b' }),
      s.set('ghost-c', { v: 'c' }),
    ]);
    expect(await s.get('ghost-a')).toEqual({ v: 'a' });
    expect(await s.get('ghost-b')).toEqual({ v: 'b' });
    expect(await s.get('ghost-c')).toEqual({ v: 'c' });
  });

  it('acknowledged write survives a new backend instance (restart)', async () => {
    const s1 = createGhostKvBackend({ getRootDir: () => dir });
    await s1.set('ghost-a', { persisted: true, n: 7 });
    const s2 = createGhostKvBackend({ getRootDir: () => dir });
    expect(await s2.get('ghost-a')).toEqual({ persisted: true, n: 7 });
  });

  it('failed write rejects and does not leave partial file', async () => {
    const s = createGhostKvBackend({
      getRootDir: () => dir,
      validate: () => false,
    });
    await expect(s.set('ghost-a', { x: 1 })).rejects.toThrow();
    // no file written
    expect(fs.existsSync(path.join(dir, 'ghost-a.json'))).toBe(false);
  });

  it('failed read propagates (unreadable dir)', async () => {
    // make a directory where a file is expected
    fs.mkdirSync(path.join(dir, 'ghost-a.json'));
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await expect(s.get('ghost-a')).rejects.toThrow();
  });

  it('write is atomic: no .tmp left behind', async () => {
    const s = createGhostKvBackend({ getRootDir: () => dir });
    await s.set('ghost-a', { x: 1 });
    const files = fs.readdirSync(dir);
    expect(files).toContain('ghost-a.json');
    expect(files.some(f => f.endsWith('.tmp'))).toBe(false);
  });
});
