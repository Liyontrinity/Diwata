import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import JSZip from 'jszip';
import { installTool } from '../installer';
import { createPermissionRegistry } from '../../permission-registry/permissionRegistry';
import { createIncidentStore } from '../../incident-management/incidentStore';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

describe('installer permission routing', () => {
  it('blocks install when permission is denied and records an incident', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'perm-install-'));
    roots.push(root);
    const artifact = {
      id: 'gh', version: '1.2.3', host: 'darwin-arm64',
      url: 'https://publisher.test/gh.zip', sha256: 'a'.repeat(64),
      format: 'zip' as const, executable: 'gh/bin/gh',
    };
    const regPath = path.join(root, 'reg.json');
    const registry = createPermissionRegistry({ filePath: regPath });
    // component not registered => deny
    const incidentPath = path.join(root, 'incidents.json');
    const incidentStore = createIncidentStore({ filePath: incidentPath });
    const download = vi.fn();
    await expect(
      installTool(
        { root, artifact, signal: new AbortController().signal, onProgress: () => {}, validate: async () => true },
        { download, permissionRegistry: registry, incidentStore, componentId: 'unknown-comp' },
      ),
    ).rejects.toThrow(/permission denied/);
    expect(download).not.toHaveBeenCalled();
    const incidents = await incidentStore.listIncidents();
    expect(incidents).toHaveLength(1);
  });

  it('runs install when permission is allowed', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'perm-install-'));
    roots.push(root);
    const artifact = {
      id: 'gh', version: '1.2.3', host: 'darwin-arm64',
      url: 'https://publisher.test/gh.zip', sha256: 'a'.repeat(64),
      format: 'zip' as const, executable: 'gh/bin/gh',
    };
    const regPath = path.join(root, 'reg.json');
    const registry = createPermissionRegistry({ filePath: regPath });
    registry.saveComponent({ componentId: 'managed-tools-installer', allowed: ['install_software'] });
    const archive = await new JSZip().file('gh/bin/gh', 'executable').generateAsync({ type: 'nodebuffer' });
    const executable = await installTool(
      { root, artifact, signal: new AbortController().signal, onProgress: () => {}, validate: async () => true },
      { download: async (opts: { targetPath: string }) => { await writeFile(opts.targetPath, archive); }, permissionRegistry: registry },
    );
    expect(executable).toContain('gh');
  });
});
