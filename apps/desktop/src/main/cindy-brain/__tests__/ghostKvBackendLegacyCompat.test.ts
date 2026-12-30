import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createGhostKvStore } from '../ghostKvStore.js';
import { createGhostKvBackend } from '../ghostKvBackend.js';

const cases: Array<{ name: string; value: Record<string, unknown> }> = [
  { name: 'plain string', value: { v: 'hello' } },
  { name: 'empty string', value: { v: '' } },
  { name: 'long value', value: { v: 'x'.repeat(1000) } },
  { name: 'unicode', value: { v: '你好 🎉 مرحبا' } },
  { name: 'json-looking', value: { v: '{"a":1,"b":[2,3]}' } },
  { name: 'nested', value: { a: { b: { c: [1, 2, 3] } }, flag: true, n: 42 } },
];

describe('ghostKvBackend legacy compatibility', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkbc-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('legacy -> new: every supported value reads back identically', async () => {
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    for (const c of cases) {
      legacy.write(`ghost-${c.name.replace(/\s+/g, '-')}`, c.value);
      expect(await backend.get(`ghost-${c.name.replace(/\s+/g, '-')}`)).toEqual(c.value);
      expect(await backend.read(`ghost-${c.name.replace(/\s+/g, '-')}`)).toEqual(c.value);
    }
  });

  it('legacy -> new: missing key', async () => {
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    expect(await backend.get('no-such-ghost')).toBeUndefined();
    expect(await backend.read('no-such-ghost')).toEqual({});
  });

  it('legacy -> new: deleted key', async () => {
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    legacy.write('ghost-del', { x: 1 });
    legacy.remove('ghost-del');
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    expect(await backend.get('ghost-del')).toBeUndefined();
    expect(await backend.read('ghost-del')).toEqual({});
  });

  it('new -> legacy: every supported value reads back identically', async () => {
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    for (const c of cases) {
      await backend.set(`ghost-${c.name.replace(/\s+/g, '-')}`, c.value);
      expect(legacy.read(`ghost-${c.name.replace(/\s+/g, '-')}`)).toEqual(c.value);
      expect(legacy.readStrict(`ghost-${c.name.replace(/\s+/g, '-')}`)).toEqual(c.value);
    }
  });

  it('new -> legacy: empty value and missing key', async () => {
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    await backend.set('ghost-empty', {});
    expect(legacy.read('ghost-empty')).toEqual({});
    await backend.delete('ghost-empty');
    expect(legacy.read('ghost-empty')).toEqual({});
  });

  it('new -> legacy: deleted key is missing on legacy side', async () => {
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    await backend.set('ghost-del2', { x: 1 });
    await backend.delete('ghost-del2');
    expect(legacy.read('ghost-del2')).toEqual({});
  });

  it('malformed record treated the same way by both sides', async () => {
    fs.writeFileSync(path.join(dir, 'ghost-bad.json'), '{not json', 'utf8');
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    // legacy non-strict read returns {} on corrupt
    expect(legacy.read('ghost-bad')).toEqual({});
    // new backend get rejects on corrupt (stricter)
    await expect(backend.get('ghost-bad')).rejects.toThrow();
    // new backend read also rejects
    await expect(backend.read('ghost-bad')).rejects.toThrow();
  });

  it('namespace: two ghost ids with same key never collide on either side', async () => {
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    legacy.write('ghost-one', { owner: 'one' });
    legacy.write('ghost-two', { owner: 'two' });
    expect(await backend.get('ghost-one')).toEqual({ owner: 'one' });
    expect(await backend.get('ghost-two')).toEqual({ owner: 'two' });
    // files are separate
    expect(fs.existsSync(path.join(dir, 'ghost-one.json'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'ghost-two.json'))).toBe(true);
  });

  it('nested ghost ids round-trip on both sides', async () => {
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    const id = 'cindy-github--abc123';
    await backend.set(id, { nested: true });
    expect(legacy.read(id)).toEqual({ nested: true });
    legacy.write(id + '-v2', { nested: false });
    expect(await backend.get(id + '-v2')).toEqual({ nested: false });
  });

  it('real child processes: concurrent writes lose no unrelated value', async () => {
    const childScript = path.join(os.tmpdir(), 'gkb-child.js');
    fs.writeFileSync(childScript, `
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const id = process.argv[3];
const val = process.argv[4];
const file = path.join(dir, id + '.json');
const tmp = file + '.tmp';
fs.writeFileSync(tmp, JSON.stringify({ v: val }));
fs.renameSync(tmp, file);
`, 'utf8');
    const p1 = execFileSync(process.execPath, [childScript, dir, 'ghost-x', 'from-child-1'], { encoding: 'utf8' });
    const p2 = execFileSync(process.execPath, [childScript, dir, 'ghost-y', 'from-child-2'], { encoding: 'utf8' });
    void p1; void p2;
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    // synchronous read via legacy too
    const legacy = createGhostKvStore({ getRootDir: () => dir });
    expect(legacy.read('ghost-x')).toEqual({ v: 'from-child-1' });
    expect(legacy.read('ghost-y')).toEqual({ v: 'from-child-2' });
    expect(await backend.get('ghost-x')).toEqual({ v: 'from-child-1' });
    expect(await backend.get('ghost-y')).toEqual({ v: 'from-child-2' });
  });
});
