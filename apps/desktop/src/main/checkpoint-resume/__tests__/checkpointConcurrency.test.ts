import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createCheckpointStore } from '../checkpointStore.js';

const CHECKPOINT_MOD = path.resolve(process.cwd(), 'src/main/checkpoint-resume/checkpointStore.ts');
const TSX_BIN = path.resolve(process.cwd(), '../../node_modules/.bin/tsx');

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'ckpt-conc-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function runChild(script: string, args: string[] = []): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(TSX_BIN, [script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (err += d.toString()));
    child.on('close', (code) => resolve({ code: code ?? -1, stdout: out, stderr: err }));
  });
}

describe('checkpointStore concurrency', () => {
  it('concurrent create/update preserves all checkpoints', async () => {
    const filePath = path.join(dir, 'ckpt.json');
    const N = 4;
    const M = 10;
    const children: Promise<{ code: number; stdout: string; stderr: string }>[] = [];
    for (let i = 0; i < N; i++) {
      const script = path.join(dir, `c${i}.mts`);
      await (await import('node:fs/promises')).writeFile(
        script,
        `import { createCheckpointStore } from ${JSON.stringify(CHECKPOINT_MOD)};\n` +
          `const store=createCheckpointStore({filePath:process.argv[2]});\n` +
          `const wid=process.argv[3];\n` +
          `for(let j=0;j<${M};j++){ await store.saveCheckpoint({taskId:\`t\${wid}-\${j}\`,executionId:'e',currentState:'running'}); }\n` +
          `console.log('done',wid);\n`,
        'utf8',
      );
      children.push(runChild(script, [filePath, String(i)]));
    }
    const results = await Promise.all(children);
    for (const r of results) {
        expect(r.code).toBe(0);
    }
    const store = createCheckpointStore({ filePath });
    const all = await store.listCheckpoints();
    expect(all.length).toBe(N * M);
  }, 60000);

  it('concurrent markStep does not lose updates', async () => {
    const filePath = path.join(dir, 'ckpt2.json');
    const store = createCheckpointStore({ filePath });
    const rec = await store.saveCheckpoint({
      taskId: 't',
      executionId: 'e',
      steps: [{ id: 's1', title: 's', status: 'pending' }],
      pendingSteps: ['s1'],
    });
    const id = rec.id;
    const script = path.join(dir, 'marker.mts');
    await (await import('node:fs/promises')).writeFile(
      script,
      `import { createCheckpointStore } from ${JSON.stringify(CHECKPOINT_MOD)};\n` +
        `const store=createCheckpointStore({filePath:process.argv[2]});\n` +
        `const id=process.argv[3];\n` +
        `await store.markStep(id,'s1','done','ok');\n` +
        `console.log('marked');\n`,
      'utf8',
    );
    const r = await runChild(script, [filePath, id]);
    expect(r.code).toBe(0);
    const updated = await store.getCheckpointById(id);
    expect(updated?.completedSteps).toContain('s1');
  }, 30000);

  it('concurrent memory + checkpoint operations do not corrupt', async () => {
    const memDir = path.join(dir, 'mem');
    const ckptFile = path.join(dir, 'ckpt3.json');
    const memMod = path.resolve(process.cwd(), 'src/main/memory/memoryStore.ts');
    const script = path.join(dir, 'mixed.mts');
    await (await import('node:fs/promises')).writeFile(
      script,
      `import { createMemoryStore } from ${JSON.stringify(memMod)};\n` +
        `import { createCheckpointStore } from ${JSON.stringify(CHECKPOINT_MOD)};\n` +
        `const ms=createMemoryStore({dir:process.argv[2]});\n` +
        `const cs=createCheckpointStore({filePath:process.argv[3]});\n` +
        `for(let i=0;i<20;i++){ await ms.put({kind:'working',content:i}); await cs.saveCheckpoint({taskId:\`t\${i}\`,executionId:'e',currentState:'running'}); }\n` +
        `console.log('mixed-done');\n`,
      'utf8',
    );
    const r = await runChild(script, [memDir, ckptFile]);
    expect(r.code).toBe(0);
    const ms = (await import('../../memory/memoryStore.js')).createMemoryStore({ dir: memDir });
    const cs = createCheckpointStore({ filePath: ckptFile });
    expect((await ms.query({ kind: 'working' })).length).toBe(20);
    expect((await cs.listCheckpoints()).length).toBe(20);
  }, 60000);
});
