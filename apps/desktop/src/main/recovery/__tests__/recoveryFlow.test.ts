import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createCheckpointStore } from '../../checkpoint-resume/checkpointStore.js';
import { createIncidentStore } from '../../incident-management/incidentStore.js';
import { createPermissionRegistry } from '../../permission-registry/permissionRegistry.js';
import { createMemoryStore } from '../../memory/memoryStore.js';
import { runStartupHealth } from '../../health/startupHealth.js';
import { runRecovery } from '../recoveryFlow.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'recovery-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function setupRegistry(allowed: string[] = ['read_local_files', 'write_local_files']) {
  const filePath = path.join(dir, 'perms.json');
  await writeFile(filePath, JSON.stringify({ components: { 'recovery-flow': { componentId: 'recovery-flow', allowed } } }), 'utf8');
  return createPermissionRegistry({ filePath });
}

describe('recovery flow', () => {
  it('resumes after simulated crash mid-workflow', async () => {
    const ckptPath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath: ckptPath });
    const rec = await store.saveCheckpoint({ taskId: 't1', executionId: 'e1', pendingSteps: ['s1'], steps: [{ id: 's1', title: 'step', status: 'pending' }], requiredPermissions: [] });
    await store.markStep(rec.id, 's1', 'running');

    const incidentStore = createIncidentStore({ filePath: path.join(dir, 'inc.json') });
    const registry = await setupRegistry();
    const memoryStore = createMemoryStore({ dir: path.join(dir, 'mem') });

    let sideEffectCount = 0;
    let landed = false;
    const result = await runRecovery(
      { checkpointStore: store, incidentStore, permissionRegistry: registry, memoryStore, startupReport: null },
      't1', 'e1', 'side1',
      async () => { sideEffectCount += 1; landed = true; },
      async () => landed,
    );
    expect(result.status).toBe('resumed');
    expect(result.sideEffectRan).toBe(true);
    expect(sideEffectCount).toBe(1);
    const has = await store.hasSideEffect(result.checkpoint!.id, 'side1');
    expect(has).toBe(true);
  });

  it('double recovery run produces no duplicated side effect', async () => {
    const ckptPath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath: ckptPath });
    await store.saveCheckpoint({ taskId: 't1', executionId: 'e1', pendingSteps: ['s1'], steps: [{ id: 's1', title: 'step', status: 'pending' }], requiredPermissions: [] });

    const registry = await setupRegistry();
    const memoryStore = createMemoryStore({ dir: path.join(dir, 'mem') });

    let sideEffectCount = 0;
    let landed = false;
    const r1 = await runRecovery(
      { checkpointStore: store, permissionRegistry: registry, memoryStore, startupReport: null },
      't1', 'e1', 'side1', async () => { sideEffectCount += 1; landed = true; }, async () => landed,
    );
    expect(r1.status).toBe('resumed');
    const r2 = await runRecovery(
      { checkpointStore: store, permissionRegistry: registry, memoryStore, startupReport: null },
      't1', 'e1', 'side1', async () => { sideEffectCount += 1; }, async () => true,
    );
    expect(r2.status).toBe('already_recovered');
    expect(sideEffectCount).toBe(1);
  });

  it('resume blocked after a revocation', async () => {
    const ckptPath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath: ckptPath });
    await store.saveCheckpoint({ taskId: 't1', executionId: 'e1', pendingSteps: ['s1'], steps: [{ id: 's1', title: 'step', status: 'pending' }], requiredPermissions: ['spend_money'] });

    // registry without spend_money
    const registry = await setupRegistry(['read_local_files', 'write_local_files']);
    const incidentStore = createIncidentStore({ filePath: path.join(dir, 'inc.json') });

    const result = await runRecovery(
      { checkpointStore: store, incidentStore, permissionRegistry: registry, startupReport: null },
      't1', 'e1', 'side1', async () => {}, async () => true,
    );
    expect(result.status).toBe('blocked');
    expect(result.reason).toContain('permission_revoked');
    const incidents = await incidentStore.listIncidents();
    expect(incidents.length).toBeGreaterThan(0);
    expect(JSON.stringify(incidents[0].evidence)).toContain('t1');
  });

  it('resume blocked after an expiry', async () => {
    const ckptPath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath: ckptPath });
    await store.saveCheckpoint({ taskId: 't1', executionId: 'e1', pendingSteps: ['s1'], steps: [{ id: 's1', title: 'step', status: 'pending' }], requiredPermissions: [] });

    const registry = await setupRegistry();
    const result = await runRecovery(
      { checkpointStore: store, permissionRegistry: registry, startupReport: null, permissionExpiry: { 'write_local_files': 0 }, now: () => 1000 },
      't1', 'e1', 'side1', async () => {}, async () => true,
    );
    expect(result.status).toBe('blocked');
    expect(result.reason).toContain('permission_expired');
  });

  it('incident recorded with resume context', async () => {
    const ckptPath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath: ckptPath });
    await store.saveCheckpoint({ taskId: 't2', executionId: 'e2', pendingSteps: ['s1', 's2'], completedSteps: ['s0'], steps: [{ id: 's1', title: 'step', status: 'pending' }], requiredPermissions: ['spend_money'] });

    const registry = await setupRegistry(['read_local_files', 'write_local_files']); // revoke spend_money
    const incidentStore = createIncidentStore({ filePath: path.join(dir, 'inc.json') });

    const result = await runRecovery(
      { checkpointStore: store, incidentStore, permissionRegistry: registry, startupReport: null },
      't2', 'e2', 'side1', async () => {}, async () => true,
    );
    expect(result.status).toBe('blocked');
    const incidents = await incidentStore.listIncidents();
    expect(incidents.length).toBeGreaterThan(0);
    const ev = JSON.stringify(incidents[0]);
    expect(ev).toContain('t2');
  });

  it('fatal versus degraded startup path', async () => {
    const ckptPath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath: ckptPath });
    await store.saveCheckpoint({ taskId: 't1', executionId: 'e1', pendingSteps: [], requiredPermissions: [] });

    const registry = await setupRegistry();
    const fatalReport = await runStartupHealth({ checks: [{ name: 'db', run: () => ({ status: 'failed', detail: 'down' }) }] });
    const rFatal = await runRecovery(
      { checkpointStore: store, permissionRegistry: registry, startupReport: fatalReport },
      't1', 'e1', 'side1', async () => {}, async () => true,
    );
    expect(rFatal.status).toBe('aborted');
    expect(rFatal.reason).toBe('fatal_startup');

    const degradedReport = await runStartupHealth({ checks: [{ name: 'cache', run: () => ({ status: 'degraded', detail: 'slow' }) }] });
    const rDeg = await runRecovery(
      { checkpointStore: store, permissionRegistry: registry, startupReport: degradedReport },
      't1', 'e1', 'side1', async () => {}, async () => true,
    );
    expect(rDeg.degraded).toBe(true);
    expect(rDeg.status).not.toBe('aborted');
  });

  it('concurrent checkpoint plus recovery plus memory operations', async () => {
    const ckptPath = path.join(dir, 'ckpt.json');
    const store = createCheckpointStore({ filePath: ckptPath });
    await store.saveCheckpoint({ taskId: 't1', executionId: 'e1', pendingSteps: ['s1'], steps: [{ id: 's1', title: 'step', status: 'pending' }], requiredPermissions: [] });

    const registry = await setupRegistry();
    const memoryStore = createMemoryStore({ dir: path.join(dir, 'mem') });

    const results = await Promise.all([
      runRecovery({ checkpointStore: store, permissionRegistry: registry, memoryStore, startupReport: null }, 't1', 'e1', 'side1', async () => {}, async () => true),
      memoryStore.put({ kind: 'semantic', content: 'concurrent' }),
      store.listCheckpoints(),
    ]);
    expect(results[0].status).toBeDefined();
  });
});
