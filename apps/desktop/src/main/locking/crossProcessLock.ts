// Cross-process locking foundation for DIWATA (AEGIS reliability).
//
// Uses SQLite (better-sqlite3, already a desktop dependency) as the backend.
// Each lock acquisition opens its own connection and runs `BEGIN IMMEDIATE`,
// which SQLite serialises across processes via its file-level locking
// protocol. The transaction stays open for the whole critical section, so a
// crashed process loses its lock when its connection closes (SQLite rolls
// back the open transaction). There are no stale locks to clean up.
//
// Ownership is recorded as a token; release only commits when the token matches.
// Acquisition retries with exponential backoff up to a bounded timeout.

import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

export class LockTimeoutError extends Error {
  constructor(resource: string, timeoutMs: number) {
    super(`Timed out acquiring lock for ${resource} after ${timeoutMs}ms`);
    this.name = 'LockTimeoutError';
  }
}

export interface LockOptions {
  timeoutMs?: number;
  retryMs?: number;
  maxRetryMs?: number;
  owner?: string;
}

export interface LockHandle {
  readonly lockFile: string;
  readonly resource: string;
  readonly owner: string;
  release(): void;
}

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_RETRY_MS = 25;
const DEFAULT_MAX_RETRY_MS = 250;

function openDb(lockFile: string): Database.Database {
  const dir = path.dirname(lockFile);
  fs.mkdirSync(dir, { recursive: true });
  const db = new Database(lockFile);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 0');
  db.exec(
    'CREATE TABLE IF NOT EXISTS locks (resource TEXT PRIMARY KEY, owner TEXT NOT NULL, acquiredAt INTEGER NOT NULL)',
  );
  return db;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isBusy(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  if (code === 'SQLITE_BUSY' || code === 'SQLITE_BUSY_SNAPSHOT' || code === 'SQLITE_LOCKED') {
    return true;
  }
  const msg = String((err as Error).message ?? '');
  return /SQLITE_BUSY|database is locked/i.test(msg);
}

export async function acquireLock(
  lockFile: string,
  resource: string,
  options?: LockOptions,
): Promise<LockHandle> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const baseRetry = options?.retryMs ?? DEFAULT_RETRY_MS;
  const maxRetry = options?.maxRetryMs ?? DEFAULT_MAX_RETRY_MS;
  const owner = options?.owner ?? `${process.pid}:${randomUUID()}`;

  const deadline = Date.now() + timeoutMs;
  let retry = baseRetry;

  while (true) {
    let db!: Database.Database;
    let inTx = false;
    try {
      db = openDb(lockFile);
      db.exec('BEGIN IMMEDIATE');
      inTx = true;
      db.prepare(
        'INSERT INTO locks (resource, owner, acquiredAt) VALUES (?, ?, ?) ' +
          'ON CONFLICT(resource) DO UPDATE SET owner=excluded.owner, acquiredAt=excluded.acquiredAt',
      ).run(resource, owner, Date.now());

      let released = false;
      const handle: LockHandle = {
        lockFile,
        resource,
        owner,
        release() {
          if (released) return;
          released = true;
          try {
            const row = db
              .prepare('SELECT owner FROM locks WHERE resource = ?')
              .get(resource) as { owner: string } | undefined;
            if (row && row.owner !== owner) {
              try {
                db.exec('ROLLBACK');
              } catch {
                // ignore
              }
              return;
            }
            db.exec('COMMIT');
          } catch {
            try {
              db.exec('ROLLBACK');
            } catch {
              // ignore
            }
          } finally {
            try {
              db.prepare('DELETE FROM locks WHERE resource = ? AND owner = ?').run(resource, owner);
            } catch {
              // ignore
            }
            try {
              db.close();
            } catch {
              // ignore
            }
          }
        },
      };
      return handle;
    } catch (err) {
      if (inTx) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
      }
      try {
        db.close();
      } catch {
        // ignore
      }
      if (isBusy(err)) {
        if (Date.now() >= deadline) {
          throw new LockTimeoutError(resource, timeoutMs);
        }
        await sleep(Math.min(retry, maxRetry));
        retry = Math.min(retry * 2, maxRetry);
        continue;
      }
      throw err;
    }
  }
}

export async function withLock<T>(
  lockFile: string,
  resource: string,
  fn: () => T | Promise<T>,
  options?: LockOptions,
): Promise<T> {
  const handle = await acquireLock(lockFile, resource, options);
  try {
    return await fn();
  } finally {
    handle.release();
  }
}

export async function acquireLocks(
  lockFile: string,
  resources: string[],
  options?: LockOptions,
): Promise<LockHandle[]> {
  const sorted = [...new Set(resources)].sort();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const baseRetry = options?.retryMs ?? DEFAULT_RETRY_MS;
  const maxRetry = options?.maxRetryMs ?? DEFAULT_MAX_RETRY_MS;
  const owner = options?.owner ?? `${process.pid}:${randomUUID()}`;

  const deadline = Date.now() + timeoutMs;
  let retry = baseRetry;

  while (true) {
    let db!: Database.Database;
    let inTx = false;
    try {
      db = openDb(lockFile);
      db.exec('BEGIN IMMEDIATE');
      inTx = true;
      for (const r of sorted) {
        db.prepare(
          'INSERT INTO locks (resource, owner, acquiredAt) VALUES (?, ?, ?) ' +
            'ON CONFLICT(resource) DO UPDATE SET owner=excluded.owner, acquiredAt=excluded.acquiredAt',
        ).run(r, owner, Date.now());
      }
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        try {
          db.exec('COMMIT');
        } catch {
          try {
            db.exec('ROLLBACK');
          } catch {
            // ignore
          }
        } finally {
          for (const r of sorted) {
            try {
              db.prepare('DELETE FROM locks WHERE resource = ? AND owner = ?').run(r, owner);
            } catch {
              // ignore
            }
          }
          try {
            db.close();
          } catch {
            // ignore
          }
        }
      };
      const handles: LockHandle[] = sorted.map((r) => ({
        lockFile,
        resource: r,
        owner,
        release,
      }));
      return handles;
    } catch (err) {
      if (inTx) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
      }
      try {
        db.close();
      } catch {
        // ignore
      }
      if (isBusy(err)) {
        if (Date.now() >= deadline) {
          throw new LockTimeoutError(sorted.join(','), timeoutMs);
        }
        await sleep(Math.min(retry, maxRetry));
        retry = Math.min(retry * 2, maxRetry);
        continue;
      }
      throw err;
    }
  }
}

export async function withLocks<T>(
  lockFile: string,
  resources: string[],
  fn: () => T | Promise<T>,
  options?: LockOptions,
): Promise<T> {
  const handles = await acquireLocks(lockFile, resources, options);
  try {
    return await fn();
  } finally {
    for (let i = handles.length - 1; i >= 0; i--) {
      try {
        handles[i].release();
      } catch {
        // ignore
      }
    }
  }
}

export function closeLockConnections(): void {
  // no-op: connections are closed on release
}
