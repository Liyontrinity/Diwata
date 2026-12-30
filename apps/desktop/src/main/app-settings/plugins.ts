import { z } from 'zod';
import { isGhostHostUiSettingValue, type GhostHostUiSetting } from '@cindy/plugin-protocol';
import type { AppSettingsSection } from './service.js';

export interface PluginSettingsEntry {
  instance: string;
  title: string;
  settings: readonly GhostHostUiSetting[];
  assertCurrent(): void;
}

export interface PluginSettingsReadStore {
  read(instance: string): Record<string, unknown> | Promise<Record<string, unknown>>;
}

export interface PluginSettingsPersistence {
  read(instance: string): Record<string, unknown> | Promise<Record<string, unknown>>;
  write(instance: string, value: Record<string, unknown>): void | Promise<void>;
  lockFile?: string;
}

// Back-compat alias: legacy name now resolves to the read-only interface.
export type PluginSettingsStore = PluginSettingsReadStore;

export function createReadOnlySettingsStore(store: PluginSettingsReadStore): PluginSettingsReadStore {
  return new Proxy(store, {
    get(target, prop) {
      if (prop === 'write' || prop === 'set' || prop === 'delete' || prop === 'clear') {
        throw new Error('SETTINGS_STORE_IS_READ_ONLY');
      }
      return (target as unknown as Record<string, unknown>)[prop as string];
    },
    set() { throw new Error('SETTINGS_STORE_IS_READ_ONLY'); },
  });
}

function settingSchema(field: GhostHostUiSetting): z.ZodType {
  if (field.options) return z.union(field.options.map(option => z.literal(option.value)));
  if (field.type === 'boolean') return z.boolean();
  if (field.type === 'string') return z.string().max(field.maxLength ?? 32768);
  let schema = z.number();
  if (field.min !== undefined) schema = schema.min(field.min);
  if (field.max !== undefined) schema = schema.max(field.max);
  return schema;
}

function createMutex() {
  let chain = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.then(() => undefined, () => undefined);
    return next;
  };
}

export function createPluginSettingsSections(
  entries: readonly PluginSettingsEntry[],
  readStore: PluginSettingsReadStore,
  persist: (instance: string, value: Record<string, unknown>) => void | Promise<void>,
  lockFile?: string,
): AppSettingsSection[] {
  return entries.filter(entry => entry.settings.length).map(entry => {
    const mutex = createMutex();
    const defaults = Object.fromEntries(entry.settings.map(field => [field.id, field.default]));
    return {
      id: `plugins.${entry.instance}`, title: entry.title,
      description: entry.settings.map(field => `${field.title} ${field.description ?? ''}`).join(' '), effective: 'immediate',
      schema: z.strictObject(Object.fromEntries(entry.settings.map(field => [field.id,
        settingSchema(field).optional(),
      ]))),
      async read() {
        entry.assertCurrent();
        const saved = await readStore.read(entry.instance);
        const overrides = Object.fromEntries(entry.settings.filter(field => Object.hasOwn(saved, field.id) &&
          isGhostHostUiSettingValue(field, saved[field.id])).map(field => [field.id, saved[field.id]]));
        return { value: { ...defaults, ...overrides }, defaults, customizedKeys: Object.keys(overrides) };
      },
      async update(patch) {
        return mutex(async () => {
          entry.assertCurrent();
          const saved = await readStore.read(entry.instance);
          const next = { ...saved };
          for (const field of entry.settings) {
            if (Object.hasOwn(next, field.id) && !isGhostHostUiSettingValue(field, next[field.id])) delete next[field.id];
          }
          Object.assign(next, patch);
          entry.assertCurrent();
          await persist(entry.instance, next);
        });
      },
      async reset() {
        return mutex(async () => {
          entry.assertCurrent();
          const saved = await readStore.read(entry.instance);
          const next = { ...saved };
          for (const field of entry.settings) delete next[field.id];
          entry.assertCurrent();
          await persist(entry.instance, next);
        });
      },
    };
  });
}

let ports: (PluginSettingsPersistence & { entries(): readonly PluginSettingsEntry[] }) | undefined;
export function configurePluginSettings(value: NonNullable<typeof ports>): void { ports = value; }
export const pluginSettingsSections = (): AppSettingsSection[] => ports
  ? createPluginSettingsSections(ports.entries(), { read: (i) => ports!.read(i) }, (i, v) => ports!.write(i, v), ports.lockFile)
  : [];
