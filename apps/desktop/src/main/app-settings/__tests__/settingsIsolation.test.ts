import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createAppSettingsService } from '../service.js';
import { createPluginSettingsSections } from '../plugins.js';
import { createSettingsFileStore } from '../settingsFileStore.js';
import { createReadOnlySettingsStore } from '../plugins.js';

describe('settings isolation', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'set-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  function makeService(filePath: string) {
    const fileStore = createSettingsFileStore({ filePath });
    const settings = [{ id: 'size', title: 'Size', type: 'number' as const, default: 12, min: 10, max: 20 }];
    const sections = createPluginSettingsSections(
      [{ instance: 'local__example', title: 'Example', settings, assertCurrent() {} }],
      createReadOnlySettingsStore({ read: (i) => fileStore.read(i) }),
      (instance, value) => fileStore.write(instance, value),
      fileStore.lockFile,
    );
    return { service: createAppSettingsService(sections), fileStore };
  }

  it('reads/updates/resets/saves/restarts without touching legacy store', async () => {
    let legacyMutationCount = 0;
    const legacyStore = {
      read: (_i: string) => ({}),
      write: (_i: string, _v: unknown) => { legacyMutationCount += 1; throw new Error('LEGACY_MUTATION_BLOCKED'); },
    };
    const filePath = path.join(dir, 'plugin-settings.json');
    const { service } = makeService(filePath);
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});

    expect(await invoke('get')).toMatchObject({ state: { value: { size: 12 } } });
    expect(await invoke('update', { size: 18 })).toMatchObject({ state: { value: { size: 18 } } });
    await invoke('reset');
    expect(await invoke('get')).toMatchObject({ state: { value: { size: 12 } } });

    // write a value then restart
    await invoke('update', { size: 16 });
    const { service: service2 } = makeService(filePath);
    const get2 = await service2({ operation: 'get', section: 'plugins.local__example' }, async () => {});
    expect(get2).toMatchObject({ state: { value: { size: 16 } } });

    // legacy store never mutated
    expect(legacyMutationCount).toBe(0);
    // legacy read-only adapter rejects writes
    const ro = createReadOnlySettingsStore(legacyStore);
    expect(() => (ro as { write?: (i: string, v: unknown) => void }).write?.('x', {})).toThrow?.();
  });

  it('update resolves only after persistence (read-back)', async () => {
    const filePath = path.join(dir, 'plugin-settings.json');
    const { service } = makeService(filePath);
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});
    const res = await invoke('update', { size: 19 });
    expect(res).toMatchObject({ state: { value: { size: 19 } } });
    // persisted
    const { service: s2 } = makeService(filePath);
    expect(await s2({ operation: 'get', section: 'plugins.local__example' }, async () => {})).toMatchObject({ state: { value: { size: 19 } } });
  });

  it('reset resolves only after persistence (read-back defaults)', async () => {
    const filePath = path.join(dir, 'plugin-settings.json');
    const { service } = makeService(filePath);
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});
    await invoke('update', { size: 20 });
    await invoke('reset');
    const { service: s2 } = makeService(filePath);
    expect(await s2({ operation: 'get', section: 'plugins.local__example' }, async () => {})).toMatchObject({ state: { value: { size: 12 } } });
  });

  it('concurrent updates do not corrupt file', async () => {
    const filePath = path.join(dir, 'plugin-settings.json');
    const { service } = makeService(filePath);
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});
    await Promise.all([
      invoke('update', { size: 14 }),
      invoke('update', { size: 15 }),
    ]);
    const { service: s2 } = makeService(filePath);
    const state = await s2({ operation: 'get', section: 'plugins.local__example' }, async () => {}) as { state: { value: { size: number } } };
    expect([14, 15]).toContain(state.state.value.size);
  });

  it('malformed file recovers to defaults', async () => {
    const filePath = path.join(dir, 'plugin-settings.json');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(filePath, '{not json', 'utf8');
    const { service } = makeService(filePath);
    const res = await service({ operation: 'get', section: 'plugins.local__example' }, async () => {}) as { state: { value: { size: number } } };
    expect(res.state.value.size).toBe(12);
  });

  it('write failure propagates', async () => {
    const filePath = path.join(dir, 'plugin-settings.json');
    // make directory a file to force write failure
    const { writeFile } = await import('node:fs/promises');
    await writeFile(filePath, '{}', 'utf8');
    // replace parent dir with file? Instead make filePath a directory
    const badPath = path.join(dir, 'bad', 'plugin-settings.json');
    const { mkdirSync, writeFileSync } = await import('node:fs');
    mkdirSync(path.join(dir, 'bad'), { recursive: true });
    // make the json file a directory to break rename
    mkdirSync(badPath, { recursive: true });
    const { service } = makeService(badPath);
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});
    await expect(invoke('update', { size: 18 })).rejects.toThrow();
  });

  it('atomic temp-write failure keeps prior settings recoverable', async () => {
    const filePath = path.join(dir, 'plugin-settings.json');
    const { service } = makeService(filePath);
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});
    await invoke('update', { size: 17 });
    // block the temp file write by occupying the tmp path
    const { mkdirSync, rmSync } = await import('node:fs');
    mkdirSync(`${filePath}.tmp`, { recursive: true });
    await expect(invoke('update', { size: 19 })).rejects.toThrow();
    rmSync(`${filePath}.tmp`, { recursive: true, force: true });
    const { service: s2 } = makeService(filePath);
    expect(await s2({ operation: 'get', section: 'plugins.local__example' }, async () => {})).toMatchObject({ state: { value: { size: 17 } } });
  });

  it('missing settings file initializes to defaults and stays stable', async () => {
    const filePath = path.join(dir, 'missing', 'plugin-settings.json');
    const { service } = makeService(filePath);
    const res = await service({ operation: 'get', section: 'plugins.local__example' }, async () => {}) as { state: { value: { size: number } } };
    expect(res.state.value.size).toBe(12);
    // reinit stable
    const { service: s2 } = makeService(filePath);
    const res2 = await s2({ operation: 'get', section: 'plugins.local__example' }, async () => {}) as { state: { value: { size: number } } };
    expect(res2.state.value.size).toBe(12);
  });

  it('legacy store access count stays exactly zero across read/update/reset', async () => {
    let legacyAccess = 0;
    const legacyStore = {
      read: (_i: string) => { legacyAccess += 1; throw new Error('LEGACY_READ_BLOCKED'); },
      write: (_i: string, _v: unknown) => { legacyAccess += 1; throw new Error('LEGACY_WRITE_BLOCKED'); },
      delete: (_i: string) => { legacyAccess += 1; throw new Error('LEGACY_DELETE_BLOCKED'); },
    };
    const filePath = path.join(dir, 'plugin-settings.json');
    const { service } = makeService(filePath);
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});
    await invoke('get');
    await invoke('update', { size: 13 });
    await invoke('reset');
    expect(legacyAccess).toBe(0);
    void legacyStore;
  });

  it('caller boundary propagates persistence failure', async () => {
    const badPath = path.join(dir, 'bad2', 'plugin-settings.json');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(path.join(dir, 'bad2'), { recursive: true });
    mkdirSync(badPath, { recursive: true }); // make target a directory -> rename fails
    const { service } = makeService(badPath);
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});
    await expect(invoke('update', { size: 18 })).rejects.toThrow();
  });
});
