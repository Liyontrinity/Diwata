import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createMemoryStore } from '../memoryStore.js';

const TSX_BIN = path.resolve(process.cwd(), '../../node_modules/.bin/tsx');
const MEMORY_MOD = path.resolve(process.cwd(), 'src/main/memory/memoryStore.ts');

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mem-conc-'));
});

afterEach(async () => {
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

describe('memoryStore concurrency', () => {
  it('concurrent writers produce no lost updates', async () => {
    const storeDir = path.join(dir, 'mem');
    const N = 4;
    const M = 25;
    const children: Promise<{ code: number; stdout: string; stderr: string }>[] = [];
    for (let i = 0; i < N; i++) {
      const script = path.join(dir, `w${i}.mts`);
      await (await import('node:fs/promises')).writeFile(
        script,
        `import { createMemoryStore } from ${JSON.stringify(MEMORY_MOD)};\n` +
          `const store=createMemoryStore({dir:process.argv[2]});\n` +
          `const wid=process.argv[3];\n` +
          `for(let j=0;j<${M};j++){ await store.put({id:\`w\${wid}-\${j}\`,kind:'working',content:j,tags:['t']}); }\n` +
          `console.log('done',wid);\n`,
        'utf8',
      );
      children.push(runChild(script, [storeDir, String(i)]));
    }
    const results = await Promise.all(children);
    for (const r of results) {
      expect(r.code).toBe(0);
    }
    const store = createMemoryStore({ dir: storeDir });
    const all = await store.query({ kind: 'working' });
    expect(all.length).toBe(N * M);
    const files = await readdir(storeDir);
    expect(files.some((f) => f.includes('.corrupt-'))).toBe(false);
  }, 60000);

  it('prune under concurrency does not corrupt', async () => {
    const storeDir = path.join(dir, 'mem2');
    const store = createMemoryStore({ dir: storeDir });
    for (let i = 0; i < 50; i++) {
      await store.put({ id: `r-${i}`, kind: 'working', content: i });
    }
    const script = path.join(dir, 'pruner.mts');
    await (await import('node:fs/promises')).writeFile(
      script,
      `import { createMemoryStore } from ${JSON.stringify(MEMORY_MOD)};\n` +
        `const store=createMemoryStore({dir:process.argv[2]});\n` +
        `await store.prune();\n` +
        `console.log('pruned');\n`,
      'utf8',
    );
    const r = await runChild(script, [storeDir]);
    expect(r.code).toBe(0);
    const after = await store.reload();
    expect(typeof after).toBe('number');
  }, 30000);
});
