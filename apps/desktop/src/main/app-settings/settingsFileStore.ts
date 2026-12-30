import * as fs from 'node:fs/promises';
import * as path from 'node:path';

export interface SettingsFileStore {
  read(instance: string): Promise<Record<string, unknown>>;
  write(instance: string, value: Record<string, unknown>): Promise<void>;
  filePath: string;
}

export function createSettingsFileStore(options: { filePath: string }): SettingsFileStore {
  const filePath = options.filePath;
  let lock: Promise<void> = Promise.resolve();
  function withLock<T>(fn: () => Promise<T>): Promise<T> {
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
  return {
    filePath,
    read: (instance) => load().then((data) => {
      const v = data[instance];
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
      return {};
    }),
    write: (instance, value) => withLock(async () => {
      const data = await load();
      data[instance] = value;
      const dir = path.dirname(filePath);
      await fs.mkdir(dir, { recursive: true });
      const tmp = `${filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(data), 'utf8');
      await fs.rename(tmp, filePath);
    }),
  };
}
