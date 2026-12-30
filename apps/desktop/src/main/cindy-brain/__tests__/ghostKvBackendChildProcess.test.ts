import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';

const TSX = path.resolve(process.cwd(), '../../node_modules/.bin/tsx');
const BACKEND = path.resolve(process.cwd(), 'src/main/cindy-brain/ghostKvBackend.ts');

function exitCodeOf(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve(code ?? (signal ? 128 : -1)));
  });
}

function waitForFiles(dir: string, prefix: string, count: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const t = setInterval(() => {
      if (fs.existsSync(dir) && fs.readdirSync(dir).filter(f => f.startsWith(prefix)).length >= count) {
        clearInterval(t);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(t);
        reject(new Error(`timeout waiting for ${count} ${prefix}* files`));
      }
    }, 20);
  });
}

describe('ghostKvBackend child-process concurrency', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkbcp-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('two child processes competing read-modify-write retain both increments', async () => {
    const childScript = path.join(dir, 'child.ts');
    fs.writeFileSync(childScript, `
import { createGhostKvBackend } from ${JSON.stringify(BACKEND)};
import * as fs from 'node:fs';
import * as path from 'node:path';
async function main() {
  const dir = process.argv[2];
  const backend = createGhostKvBackend({ getRootDir: () => dir });
  const ready = path.join(dir, 'ready-' + process.pid);
  fs.writeFileSync(ready, '');
  const go = path.join(dir, 'go');
  while (!fs.existsSync(go)) await new Promise(r => setTimeout(r, 10));
  let n = 0;
  await backend.update('counter', (cur) => {
    n = (typeof cur?.n === 'number' ? cur.n : 0) + 1;
    return { n };
  });
  fs.writeFileSync(path.join(dir, 'done-' + process.pid), String(n));
  console.log('OK', n);
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
`, 'utf8');

    const child1 = spawn(TSX, [childScript, dir], { stdio: 'ignore' });
    const child2 = spawn(TSX, [childScript, dir], { stdio: 'ignore' });
    const exit1 = exitCodeOf(child1);
    const exit2 = exitCodeOf(child2);

    await waitForFiles(dir, 'ready-', 2, 15000);

    fs.writeFileSync(path.join(dir, 'go'), '');

    expect(await exit1).toBe(0);
    expect(await exit2).toBe(0);

    const { createGhostKvBackend } = await import('../ghostKvBackend.js');
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    const final = await backend.get('counter');
    expect(final).toEqual({ n: 2 });
  }, 30000);

  it('killed writer does not block a later write (lock recovery)', async () => {
    const childScript = path.join(dir, 'looper.ts');
    fs.writeFileSync(childScript, `
import { createGhostKvBackend } from ${JSON.stringify(BACKEND)};
import * as fs from 'node:fs';
import * as path from 'node:path';
async function main() {
  const dir = process.argv[2];
  const backend = createGhostKvBackend({ getRootDir: () => dir });
  const go = path.join(dir, 'go');
  while (!fs.existsSync(go)) await new Promise(r => setTimeout(r, 10));
  let i = 0;
  while (true) { await backend.set('loop', { i: i++ }); }
}
main().catch(e => { console.error(e); process.exit(1); });
`, 'utf8');

    const child = spawn(TSX, [childScript, dir], { stdio: 'ignore', detached: true });
    await new Promise(r => setTimeout(r, 200));
    fs.writeFileSync(path.join(dir, 'go'), '');
    await new Promise(r => setTimeout(r, 500));
    try { process.kill(-child.pid!, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch {} }
    await new Promise(r => setTimeout(r, 500));

    const { createGhostKvBackend } = await import('../ghostKvBackend.js');
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    await backend.set('after', { ok: true });
    expect(await backend.get('after')).toEqual({ ok: true });
  }, 30000);
});
