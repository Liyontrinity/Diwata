// Real asynchronous key-value backend for ghost KV storage.
// Owns its own persistence. Never calls the legacy synchronous store.
import fs from 'node:fs/promises';
import path from 'node:path';

import { isValidPluginStoragePart } from '../../shared/pluginIdentity.js';

import { withLock } from '../locking/crossProcessLock.js';

export const GHOST_KV_MAX_BYTES = 64 * 1024;

interface GhostKvLogger {
  warn(message: string, meta?: Record<string, unknown>): void;
}

export class GhostKvBackendError extends Error {
  constructor(
    readonly code: 'INVALID_VALUE' | 'TOO_LARGE' | 'INVALID_GHOST_ID' | 'IO_ERROR',
    message: string,
  ) {
    super(message);
    this.name = 'GhostKvBackendError';
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function serialize(value: unknown): string {
  if (!isPlainObject(value)) {
    throw new GhostKvBackendError('INVALID_VALUE', 'KV value must be a JSON object');
  }
  let text: string;
  try {
    text = JSON.stringify(value);
  } catch {
    throw new GhostKvBackendError('INVALID_VALUE', 'KV value must be JSON serializable');
  }
  if (typeof text !== 'string') {
    throw new GhostKvBackendError('INVALID_VALUE', 'KV value must be JSON serializable');
  }
  if (Buffer.byteLength(text, 'utf8') > GHOST_KV_MAX_BYTES) {
    throw new GhostKvBackendError('TOO_LARGE', `serialized value exceeds ${GHOST_KV_MAX_BYTES} bytes`);
  }
  return text;
}

function fileFor(rootDir: string, instanceKey: string): string {
  if (!isValidPluginStoragePart(instanceKey)) {
    throw new GhostKvBackendError('INVALID_GHOST_ID', `invalid ghost id: ${String(instanceKey)}`);
  }
  return path.join(rootDir, `${instanceKey}.json`);
}

export interface GhostKvBackend {
  get(key: string): Promise<Record<string, unknown> | undefined>;
  set(key: string, value: Record<string, unknown>): Promise<void>;
  update(key: string, mutator: (current: Record<string, unknown> | undefined) => Record<string, unknown>): Promise<void>;
  delete(key: string): Promise<void>;
  read(ghostId: string): Promise<Record<string, unknown>>;
  write(ghostId: string, value: Record<string, unknown>): Promise<void>;
}

export function createGhostKvBackend(options: {
  getRootDir: () => string;
  log?: GhostKvLogger;
  validate?(instanceKey: string, value: Record<string, unknown>): boolean;
  onWrite?(instanceKey: string): void;
  lockFile?: string;
}): GhostKvBackend {
  const { getRootDir, log, validate, onWrite } = options;
  const lockFile = options.lockFile ?? path.join(getRootDir(), '.ghost-kv.lock.sqlite');

  async function ensureDir(file: string): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true });
  }

  async function atomicWrite(file: string, text: string): Promise<void> {
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, text, 'utf8');
    await fs.rename(tmp, file);
  }

  return {
    async get(key: string): Promise<Record<string, unknown> | undefined> {
      let file: string;
      try {
        file = fileFor(getRootDir(), key);
      } catch {
        return undefined;
      }
      let text: string;
      try {
        text = await fs.readFile(file, 'utf8');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw err;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        log?.warn('ghost KV file corrupted', { key, error: String(err) });
        throw new GhostKvBackendError('IO_ERROR', `corrupted ghost KV file: ${key}`);
      }
      if (!isPlainObject(parsed)) return undefined;
      return parsed;
    },

    async set(key: string, value: Record<string, unknown>): Promise<void> {
      const file = fileFor(getRootDir(), key);
      const text = serialize(value);
      if (validate && !validate(key, value)) {
        throw new GhostKvBackendError('INVALID_VALUE', 'invalid registered setting');
      }
      await withLock(lockFile, `ghost-kv:${key}`, async () => {
        await ensureDir(file);
        await atomicWrite(file, text);
        onWrite?.(key);
      });
    },

    async update(key: string, mutator: (current: Record<string, unknown> | undefined) => Record<string, unknown>): Promise<void> {
      const file = fileFor(getRootDir(), key);
      await withLock(lockFile, `ghost-kv:${key}`, async () => {
        let current: Record<string, unknown> | undefined;
        try {
          const text = await fs.readFile(file, 'utf8');
          const parsed = JSON.parse(text);
          if (isPlainObject(parsed)) current = parsed;
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        }
        const value = mutator(current);
        const text = serialize(value);
        if (validate && !validate(key, value)) {
          throw new GhostKvBackendError('INVALID_VALUE', 'invalid registered setting');
        }
        await ensureDir(file);
        await atomicWrite(file, text);
        onWrite?.(key);
      });
    },

    async delete(key: string): Promise<void> {
      let file: string;
      try {
        file = fileFor(getRootDir(), key);
      } catch {
        return;
      }
      await withLock(lockFile, `ghost-kv:${key}`, async () => {
        try {
          await fs.rm(file, { force: true });
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        }
      });
    },

    async read(ghostId: string): Promise<Record<string, unknown>> {
      const v = await this.get(ghostId);
      return v ?? {};
    },

    async write(ghostId: string, value: Record<string, unknown>): Promise<void> {
      await this.set(ghostId, value);
    },
  };
}
