import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createIncidentStore } from '../incidentStore.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'incident-store-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('incidentStore', () => {
  it('an incident survives a restart', async () => {
    const filePath = path.join(dir, 'incidents.json');
    const store1 = createIncidentStore({ filePath });
    const created = await store1.createIncident({
      severity: 'P2',
      affectedComponents: ['android-runtime'],
      evidence: ['adb devices timed out'],
      rootCause: 'cold adb daemon',
      mitigation: 'retried',
      permanentFix: 'add cold-start recovery',
      prevention: 'monitor adb startup',
    });
    const store2 = createIncidentStore({ filePath });
    const found = await store2.getIncident(created.incidentId);
    expect(found).not.toBeNull();
    expect(found?.severity).toBe('P2');
    expect(found?.rootCause).toBe('cold adb daemon');
    expect(found?.affectedComponents).toEqual(['android-runtime']);
  });

  it('lists incidents', async () => {
    const filePath = path.join(dir, 'incidents.json');
    const store = createIncidentStore({ filePath });
    await store.createIncident({ severity: 'P3', rootCause: 'minor' });
    await store.createIncident({ severity: 'P1', rootCause: 'major' });
    const list = await store.listIncidents();
    expect(list).toHaveLength(2);
  });

  it('updates an incident', async () => {
    const filePath = path.join(dir, 'incidents.json');
    const store = createIncidentStore({ filePath });
    const created = await store.createIncident({ severity: 'P2', rootCause: 'x' });
    const updated = await store.updateIncident(created.incidentId, {
      mitigation: 'applied fix',
      status: 'mitigated',
    });
    expect(updated).not.toBeNull();
    expect(updated?.mitigation).toBe('applied fix');
    expect(updated?.status).toBe('mitigated');
    const found = await store.getIncident(created.incidentId);
    expect(found?.status).toBe('mitigated');
  });

  it('resolves an incident with verification', async () => {
    const filePath = path.join(dir, 'incidents.json');
    const store = createIncidentStore({ filePath });
    const created = await store.createIncident({ severity: 'P1', rootCause: 'y' });
    const resolved = await store.resolveIncident(created.incidentId, 'tests pass');
    expect(resolved).not.toBeNull();
    expect(resolved?.status).toBe('resolved');
    expect(resolved?.verification).toBe('tests pass');
  });

  it('returns null for unknown incident', async () => {
    const filePath = path.join(dir, 'incidents.json');
    const store = createIncidentStore({ filePath });
    expect(await store.getIncident('nope')).toBeNull();
    expect(await store.updateIncident('nope', { status: 'closed' })).toBeNull();
    expect(await store.resolveIncident('nope', 'v')).toBeNull();
  });

  it('a corrupt or missing store does not crash the app', async () => {
    const filePath = path.join(dir, 'incidents.json');
    const store1 = createIncidentStore({ filePath });
    expect(await store1.listIncidents()).toEqual([]);
    await writeFile(filePath, '{not json', 'utf8');
    const store2 = createIncidentStore({ filePath });
    expect(await store2.listIncidents()).toEqual([]);
    const count = await store2.reload();
    expect(count).toBe(0);
  });

  it('createIncident uses a provided id', async () => {
    const filePath = path.join(dir, 'incidents.json');
    const store = createIncidentStore({ filePath });
    const created = await store.createIncident({ incidentId: 'inc-fixed', severity: 'P4' });
    expect(created.incidentId).toBe('inc-fixed');
    expect(await store.getIncident('inc-fixed')).not.toBeNull();
  });
});
