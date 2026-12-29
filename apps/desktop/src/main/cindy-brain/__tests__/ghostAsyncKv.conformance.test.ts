import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createGhostKvStore } from '../ghostKvStore.js';
import { adaptLegacyGhostKvStore, type AsyncGhostKvStore } from '../ghostAsyncKv.js';

describe('ghostAsyncKv conformance (legacy adapter)', () => {
  let root: string;
  let store: AsyncGhostKvStore;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-async-kv-test-'));
    store = adaptLegacyGhostKvStore(createGhostKvStore({ getRootDir: () => root }));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('missing key returns undefined', async () => {
    expect(await store.get('nope')).toBeUndefined();
  });

  it('empty value round-trips', async () => {
    await store.set('empty', {});
    expect(await store.get('empty')).toEqual({});
  });

  it('delete of missing key resolves', async () => {
    await expect(store.delete('missing')).resolves.toBeUndefined();
  });

  it('overwrite replaces value', async () => {
    await store.set('k', { a: 1 });
    await store.set('k', { b: 2 });
    expect(await store.get('k')).toEqual({ b: 2 });
  });

  it('malformed record rejected by set (non-object)', async () => {
    await expect(store.set('k', null as never)).rejects.toThrow();
    await expect(store.set('k', 'str' as never)).rejects.toThrow();
  });

  it('concurrent operations do not lose unrelated values', async () => {
    await Promise.all([
      store.set('a', { v: 1 }),
      store.set('b', { v: 2 }),
      store.set('c', { v: 3 }),
    ]);
    expect(await store.get('a')).toEqual({ v: 1 });
    expect(await store.get('b')).toEqual({ v: 2 });
    expect(await store.get('c')).toEqual({ v: 3 });
  });

  it('failed write reports error (read-only store)', async () => {
    const ro = adaptLegacyGhostKvStore(
      createGhostKvStore({ getRootDir: () => root, readOnly: true }),
    );
    await expect(ro.set('k', { v: 1 })).rejects.toThrow();
    expect(await ro.get('k')).toBeUndefined();
  });
});
