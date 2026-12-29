import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runStartupHealth, readLastHealthReport } from '../startupHealth.js';
import { createIncidentStore } from '../../incident-management/incidentStore.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'startup-health-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('startupHealth', () => {
  it('all-ok: overall ok when every check passes', async () => {
    let clock = 0;
    const now = () => (clock += 5);
    const checks = [
      { name: 'store:permission', run: () => ({ status: 'ok' as const, detail: 'readable+writable' }) },
      { name: 'mcp:tool', run: () => ({ status: 'ok' as const, detail: 'responds' }) },
    ];
    const report = await runStartupHealth({ checks, now });
    expect(report.overall).toBe('ok');
    expect(report.checks).toHaveLength(2);
    expect(report.checks.every((c) => c.status === 'ok')).toBe(true);
    expect(report.checks[0].durationMs).toBeGreaterThanOrEqual(0);
  });

  it('store write probe fails: overall failed and incident raised', async () => {
    const now = () => 1000;
    const incidentPath = path.join(dir, 'incidents.json');
    const incidentStore = createIncidentStore({ filePath: incidentPath });
    const checks = [
      { name: 'store:memory', run: () => { throw new Error('write probe failed'); } },
    ];
    const report = await runStartupHealth({ checks, now, incidentStore });
    expect(report.overall).toBe('failed');
    expect(report.checks[0].status).toBe('failed');
    expect(report.checks[0].detail).toContain('write probe failed');
    const incidents = await incidentStore.listIncidents();
    expect(incidents).toHaveLength(1);
    expect(incidents[0].affectedComponents).toEqual(['store:memory']);
  });

  it('mcp tool missing: reported as degraded/failed', async () => {
    const now = () => 1000;
    const checks = [
      { name: 'mcp:missing-tool', run: () => ({ status: 'degraded' as const, detail: 'tool not registered' }) },
    ];
    const report = await runStartupHealth({ checks, now });
    expect(report.overall).toBe('degraded');
    expect(report.checks[0].status).toBe('degraded');
    expect(report.checks[0].detail).toBe('tool not registered');
  });

  it('writes report and rotates to last 20 runs', async () => {
    const reportFilePath = path.join(dir, 'health.json');
    for (let i = 0; i < 22; i++) {
      let n = 0;
      const now = () => (n += 1);
      await runStartupHealth({
        checks: [{ name: `check-${i}`, run: () => ({ status: 'ok' as const, detail: 'ok' }) }],
        now,
        reportFilePath,
      });
    }
    const last = await readLastHealthReport(reportFilePath);
    expect(last).not.toBeNull();
    const runs = JSON.parse(await readFile(reportFilePath, 'utf8'));
    expect(Array.isArray(runs.runs)).toBe(true);
    expect(runs.runs.length).toBe(20);
    // last run should be the 22nd (index 21) check name
    expect(last!.checks[0].name).toBe('check-21');
  });
});
