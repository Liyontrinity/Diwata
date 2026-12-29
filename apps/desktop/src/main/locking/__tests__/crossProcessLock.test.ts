import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  acquireLock,
  withLock,
  withLocks,
  closeLockConnections,
  LockTimeoutError,
} from '../crossProcessLock.js';

const TSX_BIN = path.resolve(process.cwd(), '../../node_modules/.bin/tsx');
const LOCK_MOD = path.resolve(process.cwd(), 'src/main/locking/crossProcessLock.ts');

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'cplock-'));
});

afterEach(async () => {
  closeLockConnections();
  await rm(dir, { recursive: true, force: true });
});

function runChild(script: string, args: string[] = []): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(TSX_BIN, [script, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (err += d.toString()));
    child.on('close', (code) => resolve({ code: code ?? -1, stdout: out, stderr: err }));
  });
}

function writeScript(name: string, body: string): Promise<string> {
  const p = path.join(dir, name);
  return writeFile(p, body, 'utf8').then(() => p);
}

describe('crossProcessLock', () => {
  it('times out when a lock is held', async () => {
    const lf = path.join(dir, 't.db');
    const res = 'res';
    const holder = await acquireLock(lf, res, { timeoutMs: 5000 });
    const script = await writeScript(
      'timeout-child.mts',
      `import { acquireLock } from ${JSON.stringify(LOCK_MOD)};\nconst lf=process.argv[2]; const res=process.argv[3];\ntry { const h=await acquireLock(lf,res,{timeoutMs:100}); h.release(); console.log('GOT'); process.exit(0);} catch(e){ console.error(e.name); process.exit(1);} `,
    );
    const r = await runChild(script, [lf, res]);
    holder.release();
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('LockTimeoutError');
  }, 10000);

  it('acquires after the holder releases', async () => {
    const lf = path.join(dir, 't2.db');
    const res = 'res';
    const script = await writeScript(
      'ok-child.mts',
      `import { acquireLock } from ${JSON.stringify(LOCK_MOD)};\nconst lf=process.argv[2]; const res=process.argv[3];\nconst h=await acquireLock(lf,res,{timeoutMs:2000}); h.release(); console.log('OK');`,
    );
    const holder = await acquireLock(lf, res, { timeoutMs: 5000 });
    // release after child starts waiting
    setTimeout(() => holder.release(), 200);
    const r = await runChild(script, [lf, res]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('OK');
  }, 10000);

  it('recovers when a process is killed while holding the lock', async () => {
    const lf = path.join(dir, 't3.db');
    const res = 'res';
    const holderScript = await writeScript(
      'holder.mts',
      `import { acquireLock } from ${JSON.stringify(LOCK_MOD)};\nconst lf=process.argv[2]; const res=process.argv[3];\nconst h=await acquireLock(lf,res,{timeoutMs:5000});\nconsole.log('HELD');\nawait new Promise(r=>setTimeout(r,60000));\nh.release();`,
    );
    const holder = spawn(TSX_BIN, [holderScript, lf, res], {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    await new Promise<void>((resolve) => {
      holder.stdout.on('data', (d) => {
        if (d.toString().includes('HELD')) resolve();
      });
    });
    try { process.kill(-holder.pid!, 'SIGKILL'); } catch { holder.kill('SIGKILL'); }
    await new Promise((resolve) => holder.on('close', resolve));
    await new Promise((r) => setTimeout(r, 300));
    const acquirerScript = await writeScript(
      'acq.mts',
      `import { acquireLock } from ${JSON.stringify(LOCK_MOD)};\nconst lf=process.argv[2]; const res=process.argv[3];\nconst h=await acquireLock(lf,res,{timeoutMs:3000}); h.release(); console.log('GOT');`,
    );
    const r = await runChild(acquirerScript, [lf, res]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('GOT');
  }, 15000);

  it('ignores a stale row left by a dead process', async () => {
    const lf = path.join(dir, 't4.db');
    const res = 'res';
    // create a stale row manually
    const db = new Database(lf);
    db.exec('CREATE TABLE IF NOT EXISTS locks (resource TEXT PRIMARY KEY, owner TEXT NOT NULL, acquiredAt INTEGER NOT NULL)');
    db.prepare('INSERT OR REPLACE INTO locks (resource, owner, acquiredAt) VALUES (?,?,?)').run(res, 'dead-owner', 0);
    db.close();
    closeLockConnections();
    const script = await writeScript(
      'stale.mts',
      `import { acquireLock } from ${JSON.stringify(LOCK_MOD)};\nconst lf=process.argv[2]; const res=process.argv[3];\nconst h=await acquireLock(lf,res,{timeoutMs:2000}); h.release(); console.log('GOT');`,
    );
    const r = await runChild(script, [lf, res]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('GOT');
  }, 10000);

  it('releases the lock after an exception (withLock)', async () => {
    const lf = path.join(dir, 't5.db');
    const res = 'res';
    await expect(
      withLock(lf, res, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    // next acquire succeeds
    const h = await acquireLock(lf, res, { timeoutMs: 1000 });
    h.release();
  });

  it('acquires multiple locks in sorted order (no deadlock)', async () => {
    const lf = path.join(dir, 't6.db');
    const a = withLocks(lf, ['z', 'a'], async () => {
      await new Promise((r) => setTimeout(r, 50));
      return 'done-a';
    });
    const b = withLocks(lf, ['a', 'z'], async () => {
      await new Promise((r) => setTimeout(r, 50));
      return 'done-b';
    });
    const results = await Promise.all([a, b]);
    expect(results).toContain('done-a');
    expect(results).toContain('done-b');
  }, 10000);

  it('reports LockTimeoutError instance', () => {
    expect(new LockTimeoutError('r', 10).name).toBe('LockTimeoutError');
  });
});
