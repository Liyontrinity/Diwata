import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const TSX = path.resolve(process.cwd(), '../../node_modules/.bin/tsx');
const STORE = path.resolve(process.cwd(), 'src/main/app-settings/settingsFileStore.ts');

function waitForReady(dir: string, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const t = setInterval(() => {
      const readies = fs.readdirSync(dir).filter(f => f.startsWith('ready-'));
      if (readies.length >= 2) { clearInterval(t); resolve(); }
      else if (Date.now() - start > timeoutMs) { clearInterval(t); reject(new Error('ready timeout')); }
    }, 20);
  });
}

describe('settingsFileStore child-process concurrency', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setcp-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('two child processes competing updates retain both increments', async () => {
    const filePath = path.join(dir, 'plugin-settings.json');
    const childScript = path.join(dir, 'child.ts');
    fs.writeFileSync(childScript, `
import { createSettingsFileStore } from ${JSON.stringify(STORE)};
import * as fs from 'node:fs';
import * as path from 'node:path';
async function main() {
  const filePath = process.argv[2];
  const store = createSettingsFileStore({ filePath });
  const ready = path.join(path.dirname(filePath), 'ready-' + process.pid);
  fs.writeFileSync(ready, '');
  const go = path.join(path.dirname(filePath), 'go');
  while (!fs.existsSync(go)) await new Promise(r => setTimeout(r, 10));
  await store.update('local__example', (cur) => ({ count: (typeof cur.count === 'number' ? cur.count : 0) + 1 }));
  fs.writeFileSync(path.join(path.dirname(filePath), 'done-' + process.pid), 'ok');
  console.log('OK');
}
main().catch(e => { console.error(e); process.exit(1); });
`, 'utf8');

    const c1 = spawn(TSX, [childScript, filePath], { stdio: ['ignore', 'pipe', 'pipe'] });
    const c2 = spawn(TSX, [childScript, filePath], { stdio: ['ignore', 'pipe', 'pipe'] });

    await waitForReady(dir);
    fs.writeFileSync(path.join(dir, 'go'), '');

    const code1 = await new Promise<number>((resolve) => c1.on('close', resolve));
    const code2 = await new Promise<number>((resolve) => c2.on('close', resolve));
    expect(code1).toBe(0);
    expect(code2).toBe(0);

    const { createSettingsFileStore } = await import('../settingsFileStore.js');
    const store = createSettingsFileStore({ filePath });
    const v = await store.read('local__example');
    expect(v).toEqual({ count: 2 });
  }, 30000);
});