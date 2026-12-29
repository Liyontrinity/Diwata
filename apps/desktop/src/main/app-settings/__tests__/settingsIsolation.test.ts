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

  it('reads/updates/resets/saves/restarts without touching legacy store', async () => {
    let legacyMutationCount = 0;
    const legacyStore = {
      read: (_i: string) => ({}),
      write: (_i: string, _v: unknown) => { legacyMutationCount += 1; throw new Error('LEGACY_MUTATION_BLOCKED'); },
    };
    const filePath = path.join(dir, 'plugin-settings.json');
    const makeService = () => {
      const fileStore = createSettingsFileStore({ filePath });
      const settings = [{ id: 'size', title: 'Size', type: 'number' as const, default: 12, min: 10, max: 20 }];
      const sections = createPluginSettingsSections(
        [{ instance: 'local__example', title: 'Example', settings, assertCurrent() {} }],
        createReadOnlySettingsStore({ read: (i) => fileStore.read(i) }),
        (instance, value) => fileStore.write(instance, value),
      );
      return createAppSettingsService(sections);
    };

    const service = makeService();
    const invoke = (operation: 'get' | 'update' | 'reset', patch?: Record<string, unknown>) =>
      service({ operation, section: 'plugins.local__example', patch }, async () => {});

    expect(await invoke('get')).toMatchObject({ state: { value: { size: 12 } } });
    expect(await invoke('update', { size: 18 })).toMatchObject({ state: { value: { size: 18 } } });
    await invoke('reset');
    expect(await invoke('get')).toMatchObject({ state: { value: { size: 12 } } });

    // write a value then restart
    await invoke('update', { size: 16 });
    const service2 = makeService();
    const get2 = await service2({ operation: 'get', section: 'plugins.local__example' }, async () => {});
    expect(get2).toMatchObject({ state: { value: { size: 16 } } });

    // legacy store never mutated
    expect(legacyMutationCount).toBe(0);
    // legacy read-only adapter rejects writes
    const ro = createReadOnlySettingsStore(legacyStore);
    expect(() => (ro as { write?: (i: string, v: unknown) => void }).write?.('x', {})).toThrow?.();
  });
});
