import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPermissionRegistry } from '../permissionRegistry.js';
import { enforcePermission, PermissionDeniedError } from '../permissionEnforcement.js';
import { createIncidentStore } from '../../incident-management/incidentStore.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'perm-registry-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('permissionRegistry', () => {
  it('loads a missing or corrupt file safely', async () => {
    const filePath = path.join(dir, 'missing.json');
    const reg = createPermissionRegistry({ filePath });
    expect(reg.listComponents()).toEqual([]);
    expect(reg.getComponent('anything')).toBeNull();
    expect(reg.isAllowed('anything', 'network')).toBe(false);

    await writeFile(filePath, '{not json', 'utf8');
    const reg2 = createPermissionRegistry({ filePath });
    expect(reg2.reload()).toBe(0);
    expect(reg2.listComponents()).toEqual([]);
  });

  it('denies unknown components', () => {
    const filePath = path.join(dir, 'reg.json');
    const reg = createPermissionRegistry({ filePath });
    expect(reg.decide('does-not-exist', 'network')).toEqual({
      status: 'denied',
      reason: 'unknown component: does-not-exist',
    });
  });

  it('returns needs-approval for money and message categories', async () => {
    const filePath = path.join(dir, 'reg.json');
    const reg = createPermissionRegistry({ filePath });
    reg.saveComponent({ componentId: 'finance-action', allowed: ['spend_money', 'network'] });
    reg.saveComponent({ componentId: 'im-outbound', allowed: ['send_message', 'network'] });

    expect(reg.decide('finance-action', 'spend_money')).toMatchObject({ status: 'needs_approval' });
    expect(reg.decide('im-outbound', 'send_message')).toMatchObject({ status: 'needs_approval' });
    // other declared category runs
    expect(reg.decide('finance-action', 'network')).toEqual({ status: 'allowed' });
  });

  it('allows a declared non-gated category', () => {
    const filePath = path.join(dir, 'reg.json');
    const reg = createPermissionRegistry({ filePath });
    reg.saveComponent({ componentId: 'github-star', allowed: ['network'] });
    expect(reg.isAllowed('github-star', 'network')).toBe(true);
    expect(reg.decide('github-star', 'network')).toEqual({ status: 'allowed' });
  });
});

describe('permissionEnforcement', () => {
  it('allowed call runs without throwing', async () => {
    const filePath = path.join(dir, 'reg.json');
    const reg = createPermissionRegistry({ filePath });
    reg.saveComponent({ componentId: 'github-star', allowed: ['network'] });
    const decision = await enforcePermission({
      registry: reg,
      componentId: 'github-star',
      category: 'network',
    });
    expect(decision.status).toBe('allowed');
  });

  it('denied call throws PermissionDeniedError', async () => {
    const filePath = path.join(dir, 'reg.json');
    const reg = createPermissionRegistry({ filePath });
    reg.saveComponent({ componentId: 'github-star', allowed: ['network'] });
    await expect(
      enforcePermission({ registry: reg, componentId: 'github-star', category: 'run_shell' }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('unknown component denied', async () => {
    const filePath = path.join(dir, 'reg.json');
    const reg = createPermissionRegistry({ filePath });
    await expect(
      enforcePermission({ registry: reg, componentId: 'nope', category: 'network' }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('needs-approval returned for money and message (no gate)', async () => {
    const filePath = path.join(dir, 'reg.json');
    const reg = createPermissionRegistry({ filePath });
    reg.saveComponent({ componentId: 'finance-action', allowed: ['spend_money'] });
    reg.saveComponent({ componentId: 'im-outbound', allowed: ['send_message'] });
    const d1 = await enforcePermission({ registry: reg, componentId: 'finance-action', category: 'spend_money' });
    const d2 = await enforcePermission({ registry: reg, componentId: 'im-outbound', category: 'send_message' });
    expect(d1.status).toBe('needs_approval');
    expect(d2.status).toBe('needs_approval');
  });

  it('writes an incident on denial', async () => {
    const filePath = path.join(dir, 'reg.json');
    const reg = createPermissionRegistry({ filePath });
    const incidentPath = path.join(dir, 'incidents.json');
    const incidentStore = createIncidentStore({ filePath: incidentPath });
    await expect(
      enforcePermission({
        registry: reg,
        componentId: 'unknown-comp',
        category: 'network',
        incidentStore,
      }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
    const list = await incidentStore.listIncidents();
    expect(list).toHaveLength(1);
    expect(list[0].affectedComponents).toEqual(['unknown-comp']);
  });
});
