import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { withLock } from '../locking/crossProcessLock.js';

export interface SettingsFileStore {
  read(instance: string): Promise<Record<string, unknown>>;
  write(instance: string, value: Record<string, unknown>): Promise<void>;
  update(instance: string, mutator: (current: Record<string, unknown>) => Record<string, unknown>): Promise<void>;
  lockFile: string;
  filePath: string;
}

export function createSettingsFileStore(options: { filePath: string }): SettingsFileStore {
  const filePath = options.filePath;
  const lockFile = `${filePath}.lock.sqlite`;
  let lock: Promise<void> = Promise.resolve();
  function withInProcessLock<T>(fn: () => Promise<T>): Promise<T> {
    const next = lock.then(fn, fn);
    lock = next.then(() => undefined, () => undefined);
    return next;
  }
  async function load(): Promise<Record<string, Record<string, unknown>>> {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, Record<string, unknown>>;
      }
    } catch {
      // missing or corrupt -> empty
    }
    return {};
  }
  async function atomicWriteData(data: Record<string, Record<string, unknown>>): Promise<void> {
    const dir = path.dirname(filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmp = `${filePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data), 'utf8');
    await fs.rename(tmp, filePath);
  }
  return {
    filePath,
    lockFile,
    read: (instance) => load().then((data) => {
      const v = data[instance];
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
      return {};
    }),
    write: (instance, value) => withLock(lockFile, `settings:${instance}`, () =>
      withInProcessLock(async () => {
        const data = await load();
        data[instance] = value;
        await atomicWriteData(data);
      })),
    update: (instance, mutator) => withLock(lockFile, `settings:${instance}`, () =>
      withInProcessLock(async () => {
        const data = await load();
        const current = (data[instance] && typeof data[instance] === 'object' && !Array.isArray(data[instance]))
          ? (data[instance] as Record<string, unknown>) : {};
        data[instance] = mutator(current);
        await atomicWriteData(data);
      })),
  };
}