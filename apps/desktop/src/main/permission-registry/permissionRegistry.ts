// Permission registry for DIWATA (AEGIS priority 1, gap 3).
//
// One source of truth for what each component may do. Each component declares
// the permission categories it is allowed to use. Unknown component => deny.
// A missing or corrupt registry file is treated as empty and never crashes
// the app. Writes are atomic (temp file + rename), mirroring incidentStore.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';

export type PermissionCategory =
  | 'read_local_files'
  | 'write_local_files'
  | 'run_shell'
  | 'network'
  | 'use_model'
  | 'send_message'
  | 'spend_money'
  | 'install_software'
  | 'change_machine';

export const ALL_PERMISSION_CATEGORIES: PermissionCategory[] = [
  'read_local_files',
  'write_local_files',
  'run_shell',
  'network',
  'use_model',
  'send_message',
  'spend_money',
  'install_software',
  'change_machine',
];

export const GATED_CATEGORIES: PermissionCategory[] = ['send_message', 'spend_money'];

export interface ComponentPermission {
  componentId: string;
  displayName?: string;
  allowed: PermissionCategory[];
}

export type PermissionDecision =
  | { status: 'allowed' }
  | { status: 'denied'; reason: string }
  | { status: 'needs_approval'; reason: string; category: PermissionCategory };

export interface CreatePermissionRegistryOptions {
  filePath: string;
}

export interface PermissionRegistry {
  readonly filePath: string;
  getComponent(id: string): ComponentPermission | null;
  isAllowed(id: string, category: PermissionCategory): boolean;
  decide(id: string, category: PermissionCategory): PermissionDecision;
  listComponents(): string[];
  reload(): number;
  saveComponent(comp: ComponentPermission): void;
}

const VALID_CATEGORIES = new Set<string>(ALL_PERMISSION_CATEGORIES);

function isCategory(v: unknown): v is PermissionCategory {
  return typeof v === 'string' && VALID_CATEGORIES.has(v);
}

function isComponent(v: unknown): v is ComponentPermission {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  if (typeof r.componentId !== 'string' || r.componentId.length === 0) return false;
  if (!Array.isArray(r.allowed)) return false;
  if (!r.allowed.every(isCategory)) return false;
  if (r.displayName !== undefined && typeof r.displayName !== 'string') return false;
  return true;
}

interface Snapshot {
  components: Record<string, ComponentPermission>;
}

function emptySnapshot(): Snapshot {
  return { components: {} };
}

function readSnapshot(filePath: string): Snapshot {
  let text: string;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch {
    return emptySnapshot();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return emptySnapshot();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return emptySnapshot();
  }
  const obj = parsed as Record<string, unknown>;
  const components: Record<string, ComponentPermission> = {};
  const raw = obj.components;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (isComponent(val)) {
        components[key] = { ...val, componentId: key };
      }
    }
  }
  return { components };
}

function writeSnapshot(filePath: string, snapshot: Snapshot): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
  try {
    fs.renameSync(tmp, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // ignore
    }
    throw err;
  }
}

export function createPermissionRegistry(options: CreatePermissionRegistryOptions): PermissionRegistry {
  const filePath = options.filePath;
  let snapshot: Snapshot = readSnapshot(filePath);

  return {
    filePath,
    getComponent(id) {
      return snapshot.components[id] ?? null;
    },
    isAllowed(id, category) {
      const comp = snapshot.components[id];
      if (!comp) return false;
      return comp.allowed.includes(category);
    },
    decide(id, category) {
      const comp = snapshot.components[id];
      if (!comp) {
        return { status: 'denied', reason: `unknown component: ${id}` };
      }
      if (!comp.allowed.includes(category)) {
        return { status: 'denied', reason: `component ${id} is not permitted to ${category}` };
      }
      if (GATED_CATEGORIES.includes(category)) {
        return { status: 'needs_approval', reason: `${category} requires human approval`, category };
      }
      return { status: 'allowed' };
    },
    listComponents() {
      return Object.keys(snapshot.components);
    },
    reload() {
      snapshot = readSnapshot(filePath);
      return Object.keys(snapshot.components).length;
    },
    saveComponent(comp) {
      snapshot.components[comp.componentId] = { ...comp, componentId: comp.componentId };
      writeSnapshot(filePath, snapshot);
    },
  };
}

export async function loadPermissionRegistry(filePath: string): Promise<PermissionRegistry> {
  return createPermissionRegistry({ filePath });
}
