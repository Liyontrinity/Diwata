import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { app } from 'electron';
import type { PermissionRegistry } from '../permission-registry/permissionRegistry.js';
import { enforcePermission } from '../permission-registry/permissionEnforcement.js';

const execFileAsync = promisify(execFile);

export interface ResolveWindowsInputHelperOptions {
  permissionRegistry?: PermissionRegistry;
  incidentStore?: { createIncident: (input: any) => Promise<unknown> } | null;
  componentId?: string;
}

export async function resolveWindowsInputHelper(
  kind: 'gamepad' | 'micro',
  options?: ResolveWindowsInputHelperOptions,
): Promise<string> {
  const group = kind === 'gamepad' ? 'xbox-gamepad' : 'worklouder';
  const crate = `windows-${kind}-helper`;
  const name = `cindy-windows-${kind}-helper.exe`;
  if (app.isPackaged) return path.join(process.resourcesPath, 'tools', group, name);
  const relative = path.join('native', group, crate);
  const fromApp = path.join(app.getAppPath(), relative);
  const source = fs.existsSync(fromApp) ? fromApp : path.join(__dirname, '..', '..', relative);
  const target =
    process.arch === 'arm64'
      ? 'aarch64-pc-windows-msvc'
      : process.arch === 'x64'
        ? 'x86_64-pc-windows-msvc'
        : null;
  if (!target) throw new Error('Unsupported Windows input helper architecture');
  const checkoutId = createHash('sha256')
    .update(fs.realpathSync(source))
    .digest('hex')
    .slice(0, 16);
  const targetDir = path.join(app.getPath('userData'), group, 'build', checkoutId);
  const binary = path.join(targetDir, target, 'release', name);
  const sources = [
    'Cargo.toml',
    'Cargo.lock',
    ...fs
      .readdirSync(path.join(source, 'src'))
      .filter((file) => file.endsWith('.rs'))
      .map((file) => path.join('src', file)),
  ];
  if (fs.existsSync(binary)) {
    const builtAt = fs.statSync(binary).mtimeMs;
    if (sources.every((file) => fs.statSync(path.join(source, file)).mtimeMs <= builtAt))
      return binary;
  }
  const userCargo = process.env.USERPROFILE
    ? path.join(process.env.USERPROFILE, '.cargo', 'bin', 'cargo.exe')
    : 'cargo';
  if (options?.permissionRegistry) {
    await enforcePermission({
      registry: options.permissionRegistry,
      componentId: options.componentId ?? 'windows-input-helper',
      category: 'run_shell',
      action: `build ${kind} helper`,
      incidentStore: options.incidentStore,
    });
  }
  await execFileAsync(
    fs.existsSync(userCargo) ? userCargo : 'cargo',
    [
      'build',
      '--locked',
      '--release',
      '--target',
      target,
      '--manifest-path',
      path.join(source, 'Cargo.toml'),
      '--target-dir',
      targetDir,
    ],
    { timeout: 120_000, windowsHide: true },
  );
  return binary;
}
