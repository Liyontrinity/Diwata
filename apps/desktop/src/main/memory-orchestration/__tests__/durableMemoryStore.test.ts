import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDurableMemoryStore } from '../durableMemoryStore.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'durable-memory-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('durableMemoryStore', () => {
  it('a memory survives a restart', async () => {
    const filePath = path.join(dir, 'store.json');
    const store1 = createDurableMemoryStore({ filePath });
    await store1.writeMemory('m1', { drink: 'oolong' }, {
      source: 'test',
      recordedAt: '2026-01-01T00:00:00.000Z',
      confidence: 0.9,
    });
    // simulate restart: new store instance, same file
    const store2 = createDurableMemoryStore({ filePath });
    const mem = await store2.readMemory('m1');
    expect(mem).not.toBeNull();
    expect(mem?.value).toEqual({ drink: 'oolong' });
  });

  it('provenance is kept', async () => {
    const filePath = path.join(dir, 'store.json');
    const store = createDurableMemoryStore({ filePath });
    await store.writeMemory('m2', 'v', {
      source: 'agent-x',
      recordedAt: '2026-02-02T00:00:00.000Z',
      confidence: 0.75,
    });
    const mem = await store.readMemory('m2');
    expect(mem?.provenance.source).toBe('agent-x');
    expect(mem?.provenance.confidence).toBe(0.75);
    expect(mem?.provenance.recordedAt).toBe('2026-02-02T00:00:00.000Z');
  });

  it('a correction replaces the value and the audit trail keeps the old one', async () => {
    const filePath = path.join(dir, 'store.json');
    const store = createDurableMemoryStore({ filePath });
    await store.writeMemory('m3', 'old-value', {
      source: 's',
      recordedAt: '2026-01-01T00:00:00.000Z',
      confidence: 0.5,
    });
    const result = await store.correctMemory('m3', 'new-value', {
      source: 's2',
      recordedAt: '2026-02-02T00:00:00.000Z',
      confidence: 0.9,
    }, 'was wrong');
    expect(result).not.toBeNull();
    expect(result?.memory.value).toBe('new-value');
    const trail = await store.auditTrail('m3');
    expect(trail).toHaveLength(1);
    expect(trail[0].previousValue).toBe('old-value');
    expect(trail[0].reason).toBe('was wrong');
  });

  it('a saved plan resumes after a restart', async () => {
    const filePath = path.join(dir, 'store.json');
    const store1 = createDurableMemoryStore({ filePath });
    await store1.savePlan({
      id: 'plan-1',
      title: 'Plan',
      steps: [
        { id: 's1', title: 'step one', status: 'pending' },
        { id: 's2', title: 'step two', status: 'pending' },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await store1.updateStep('plan-1', 's1', 'done');
    const store2 = createDurableMemoryStore({ filePath });
    const plan = await store2.loadPlan('plan-1');
    expect(plan).not.toBeNull();
    expect(plan?.steps[0].status).toBe('done');
    expect(plan?.steps[1].status).toBe('pending');
  });

  it('a corrupt or missing store does not crash the app', async () => {
    const filePath = path.join(dir, 'store.json');
    // missing file
    const store1 = createDurableMemoryStore({ filePath });
    expect(await store1.readMemory('nope')).toBeNull();
    expect(await store1.listMemories()).toEqual([]);
    expect(await store1.listPlans()).toEqual([]);
    // corrupt file
    const { writeFile } = await import('node:fs/promises');
    await writeFile(filePath, '{not json', 'utf8');
    const store2 = createDurableMemoryStore({ filePath });
    expect(await store2.readMemory('nope')).toBeNull();
    expect(await store2.listMemories()).toEqual([]);
    // reload handles corrupt
    const res = await store2.reload();
    expect(res.memories).toBe(0);
    expect(res.plans).toBe(0);
  });
});
