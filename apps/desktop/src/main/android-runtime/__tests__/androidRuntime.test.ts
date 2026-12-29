import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  buildArchOutputs,
  applyLowRamTuning,
  createLowRamTuning,
  createMcpRecoveryController,
  loadSavedSession,
  readSavedSession,
  reconnectMcpAfterRestart,
} from '../androidRuntime.js';

describe('androidRuntime build arch split', () => {
  it('produces both ARMv7 and ARM64 outputs from one config', () => {
    const config = { appName: 'cindy', version: '1.0.0', abis: ['armeabi-v7a', 'arm64-v8a'] };
    const outputs = buildArchOutputs(config) as unknown as { length: number; armv7?: { abi: string }; arm64?: { abi: string } } & Array<{ abi: string }>;
    expect(Array.isArray(outputs)).toBe(true);
    expect(outputs).toHaveLength(2);
    const abis = outputs.map((o) => o.abi);
    expect(abis).toContain('armeabi-v7a');
    expect(abis).toContain('arm64-v8a');
    expect(outputs.armv7?.abi).toBe('armeabi-v7a');
    expect(outputs.arm64?.abi).toBe('arm64-v8a');
  });
});

describe('androidRuntime low-RAM tuning', () => {
  it('applies the heap limit', () => {
    const tuned = applyLowRamTuning({ appName: 'cindy' }, { heapLimitBytes: 128 * 1024 * 1024 });
    expect(tuned.heapLimitBytes).toBe(128 * 1024 * 1024);
    expect(tuned.lowRam.heapLimitBytes).toBe(128 * 1024 * 1024);
    const tuning = createLowRamTuning({ heapLimitBytes: 64 * 1024 * 1024 });
    expect(tuning.heapLimitBytes).toBe(64 * 1024 * 1024);
  });
});

describe('androidRuntime MCP recovery', () => {
  it('triggers reconnect and keeps session state after a restart', async () => {
    const state = { sessionId: 's1', value: 42 };
    let connected = false;
    const controller = createMcpRecoveryController({
      initialSessionState: state as never,
      connect: async () => {
        connected = true;
        return true;
      },
    });
    const result = await controller.reconnectAfterRestart();
    expect(result.reconnected).toBe(true);
    expect(result.sessionState?.sessionId).toBe('s1');
    expect(controller.getSessionState()?.sessionId).toBe('s1');
    expect(connected).toBe(true);
  });

  it('reconnectMcpAfterRestart keeps state from loadSession', async () => {
    const result = await reconnectMcpAfterRestart({
      loadSession: async () => ({ sessionId: 'loaded', n: 7 }),
      connect: async () => true,
    });
    expect(result.reconnected).toBe(true);
    expect(result.sessionState?.sessionId).toBe('loaded');
  });
});

describe('androidRuntime saved session safety', () => {
  it('does not crash on missing or corrupt saved session', async () => {
    expect(loadSavedSession('')).toBeNull();
    expect(loadSavedSession('{not json')).toBeNull();
    expect(loadSavedSession(null)).toBeNull();
    expect(loadSavedSession(123)).toBeNull();
    expect(loadSavedSession([])).toBeNull();
    const good = loadSavedSession(JSON.stringify({ sessionId: 'abc', x: 1 }));
    expect(good?.sessionId).toBe('abc');

    const dir = await mkdtemp(path.join(os.tmpdir(), 'ar-'));
    try {
      const missing = path.join(dir, 'nope.json');
      expect(await readSavedSession(missing)).toBeNull();
      const corrupt = path.join(dir, 'bad.json');
      await writeFile(corrupt, '{bad', 'utf8');
      expect(await readSavedSession(corrupt)).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
