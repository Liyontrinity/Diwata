import * as fs from 'node:fs';
import * as path from 'node:path';

export interface SettingsFileStore {
  read(instance: string): Record<string, unknown>;
  write(instance: string, value: Record<string, unknown>): void;
  filePath: string;
}

export function createSettingsFileStore(options: { filePath: string }): SettingsFileStore {
  const filePath = options.filePath;
  function load(): Record<string, Record<string, unknown>> {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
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
    read(instance) {
      const data = load();
      const v = data[instance];
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
      return {};
    },
    write(instance, value) {
      const data = load();
      data[instance] = value;
      const dir = path.dirname(filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
      fs.renameSync(tmp, filePath);
    },
  };
}
