import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const TSX = path.resolve(process.cwd(), '../../node_modules/.bin/tsx');
const BACKEND = path.resolve(process.cwd(), 'src/main/cindy-brain/ghostKvBackend.ts');

function waitForFile(file: string, timeoutMs = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const t = setInterval(() => {
      if (fs.existsSync(file)) { clearInterval(t); resolve(); }
      else if (Date.now() - start > timeoutMs) { clearInterval(t); reject(new Error('timeout waiting for ' + file)); }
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
main().catch(e => { console.error(e); process.exit(1); });
`, 'utf8');

    const child1 = spawn(TSX, [childScript, dir], { stdio: ['ignore', 'pipe', 'pipe'] });
    const child2 = spawn(TSX, [childScript, dir], { stdio: ['ignore', 'pipe', 'pipe'] });

    // wait for both ready
    // we don't know pids filenames ahead; poll for two ready files
    await new Promise<void>((resolve, reject) => {
      const start = Date.now();
      const t = setInterval(() => {
        const readies = fs.readdirSync(dir).filter(f => f.startsWith('ready-'));
        if (readies.length >= 2) { clearInterval(t); resolve(); }
        else if (Date.now() - start > 15000) { clearInterval(t); reject(new Error('ready timeout')); }
      }, 20);
    });

    // release barrier
    fs.writeFileSync(path.join(dir, 'go'), '');

    const code1 = await new Promise<number>((resolve) => child1.on('close', resolve));
    const code2 = await new Promise<number>((resolve) => child2.on('close', resolve));
    expect(code1).toBe(0);
    expect(code2).toBe(0);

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
  // tight loop of writes
  let i = 0;
  while (true) { await backend.set('loop', { i: i++ }); }
}
main().catch(e => { console.error(e); process.exit(1); });
`, 'utf8');

    const child = spawn(TSX, [childScript, dir], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    // wait a bit then release
    await new Promise(r => setTimeout(r, 200));
    fs.writeFileSync(path.join(dir, 'go'), '');
    // let it run briefly then kill
    await new Promise(r => setTimeout(r, 500));
    try { process.kill(-child.pid!, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch {} }
    await new Promise(r => setTimeout(r, 500));

    const { createGhostKvBackend } = await import('../ghostKvBackend.js');
    const backend = createGhostKvBackend({ getRootDir: () => dir });
    await backend.set('after', { ok: true });
    expect(await backend.get('after')).toEqual({ ok: true });
  }, 30000);
});