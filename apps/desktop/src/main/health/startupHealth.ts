// Startup health checks for DIWATA (AEGIS gap 4, priority 5).
//
// Runs a set of small checks at app startup. Each check returns a status
// (ok / degraded / failed) with a detail string. A timeout applies per
// check and a failing check never crashes the app or blocks the window.
// Results are aggregated into one report, logged once as a single
// structured line, written to a file (last 20 runs kept), and any
// failed/degraded check raises an incident in the incident store with the
// check name as the affected component.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { CreateIncidentInput } from '../incident-management/incidentStore.js';

export type HealthStatus = 'ok' | 'degraded' | 'failed';

export interface HealthCheckOutcome {
  status: HealthStatus;
  detail: string;
}

export interface HealthCheck {
  name: string;
  timeoutMs?: number;
  run: () => HealthCheckOutcome | Promise<HealthCheckOutcome>;
}

export interface HealthCheckResult {
  name: string;
  status: HealthStatus;
  detail: string;
  durationMs: number;
}

export interface HealthReport {
  id: string;
  startedAt: string;
  finishedAt: string;
  overall: HealthStatus;
  checks: HealthCheckResult[];
}

export interface IncidentStoreLike {
  createIncident: (input: CreateIncidentInput) => Promise<unknown>;
}

export interface RunStartupHealthOptions {
  checks: HealthCheck[];
  now?: () => number;
  reportFilePath?: string;
  maxRuns?: number;
  incidentStore?: IncidentStoreLike | null;
  logger?: (line: string) => void;
  defaultTimeoutMs?: number;
  idGenerator?: () => string;
}

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_RUNS = 20;

function aggregate(results: HealthCheckResult[]): HealthStatus {
  if (results.some((r) => r.status === 'failed')) return 'failed';
  if (results.some((r) => r.status === 'degraded')) return 'degraded';
  return 'ok';
}

function withTimeout<T>(value: T | Promise<T>, ms: number): Promise<T> {
  const p = Promise.resolve(value);
  if (ms <= 0) return p;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('__timeout__')), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

async function readReportRuns(filePath: string): Promise<HealthReport[]> {
  try {
    const text = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed as HealthReport[];
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { runs?: unknown }).runs)) {
      return (parsed as { runs: HealthReport[] }).runs;
    }
    return [];
  } catch {
    return [];
  }
}

async function writeReportFile(filePath: string, report: HealthReport, maxRuns: number): Promise<void> {
  const runs = await readReportRuns(filePath);
  runs.push(report);
  const trimmed = runs.length > maxRuns ? runs.slice(runs.length - maxRuns) : runs;
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  await fs.writeFile(tmp, JSON.stringify({ runs: trimmed }, null, 2), 'utf8');
  try {
    await fs.rename(tmp, filePath);
  } catch (err) {
    try {
      await fs.unlink(tmp);
    } catch {
      // ignore
    }
    throw err;
  }
}

export async function readLastHealthReport(filePath: string): Promise<HealthReport | null> {
  const runs = await readReportRuns(filePath);
  if (runs.length === 0) return null;
  return runs[runs.length - 1];
}

export async function runStartupHealth(options: RunStartupHealthOptions): Promise<HealthReport> {
  const now = options.now ?? (() => Date.now());
  const defaultTimeout = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRuns = options.maxRuns ?? DEFAULT_MAX_RUNS;
  const logger = options.logger ?? ((line: string) => console.log(line));

  const startedMs = now();
  const startedAt = new Date(startedMs).toISOString();

  const results: HealthCheckResult[] = [];
  for (const check of options.checks) {
    const t0 = now();
    const timeoutMs = check.timeoutMs ?? defaultTimeout;
    let status: HealthStatus = 'failed';
    let detail = '';
    try {
      const outcome = await withTimeout(check.run(), timeoutMs);
      if (outcome && typeof outcome === 'object' && 'status' in outcome) {
        status = (outcome as HealthCheckOutcome).status;
        detail = (outcome as HealthCheckOutcome).detail;
      } else {
        status = 'ok';
        detail = 'ok';
      }
    } catch (err) {
      if (err instanceof Error && err.message === '__timeout__') {
        status = 'failed';
        detail = `timed out after ${timeoutMs}ms`;
      } else {
        status = 'failed';
        detail = err instanceof Error ? err.message : String(err);
      }
    }
    const durationMs = Math.max(0, now() - t0);
    results.push({ name: check.name, status, detail, durationMs });
  }

  const overall = aggregate(results);
  const finishedMs = now();
  const report: HealthReport = {
    id: (options.idGenerator ?? (() => `health-${startedMs}`))(),
    startedAt,
    finishedAt: new Date(finishedMs).toISOString(),
    overall,
    checks: results,
  };

  const line = JSON.stringify({ event: 'startup-health', ...report });
  try {
    logger(line);
  } catch {
    // logging must not block
  }

  if (options.reportFilePath) {
    try {
      await writeReportFile(options.reportFilePath, report, maxRuns);
    } catch {
      // file write must not block window
    }
  }

  const incidentStore = options.incidentStore;
  if (incidentStore) {
    for (const r of results) {
      if (r.status === 'failed' || r.status === 'degraded') {
        try {
          await incidentStore.createIncident({
            severity: r.status === 'failed' ? 'P2' : 'P3',
            affectedComponents: [r.name],
            evidence: [r.detail],
            rootCause: `startup health check ${r.status}: ${r.name}`,
            mitigation: 'reported at startup; window not blocked',
            permanentFix: 'fix the failing component',
            prevention: 'startup health check',
            status: 'open',
          });
        } catch {
          // incident recording must not mask health result
        }
      }
    }
  }

  return report;
}
