import { randomUUID } from 'node:crypto';
import { chmod, mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { download } from '../downloader/service.js';
import { createDownloadProgressReporter } from '../downloader/progressReporter.js';
import type { DownloadOptions } from '../downloader/types.js';
import { createLogger } from '../logger.js';
import { replaceFile } from '../utils/replaceFile.js';
import type { ToolArtifact, ToolInstallProgress } from './types.js';
import { extractToolArchive, MAX_ARCHIVE_BYTES } from './archive.js';
import type { CheckpointStore } from '../checkpoint-resume/checkpointStore.js';
import type { PermissionRegistry } from '../permission-registry/permissionRegistry.js';
import type { IncidentStore } from '../incident-management/incidentStore.js';
import { enforcePermission } from '../permission-registry/permissionEnforcement.js';

import {
  installedTool,
  toolInstallKey as key,
  toolInstallRecordPath as recordPath,
} from './installed.js';
export { installedTool } from './installed.js';

const log = createLogger('managed-tools');
export async function installTool(
  input: {
    root: string;
    artifact: ToolArtifact;
    signal: AbortSignal;
    onProgress: (progress: ToolInstallProgress) => void;
    validate: (executable: string) => Promise<boolean>;
    request?: DownloadOptions['request'];
    isUrlAllowed?: DownloadOptions['isUrlAllowed'];
    assertWritable?: () => void;
  },
  deps: {
    download?: (options: DownloadOptions) => Promise<unknown>;
    extract?: typeof extractToolArchive;
    checkpointStore?: CheckpointStore;
    permissionRegistry?: PermissionRegistry;
    incidentStore?: IncidentStore;
    componentId?: string;
  } = {},
): Promise<string> {
  const { root, artifact, signal, onProgress } = input;
  signal.throwIfAborted();
  if (deps.permissionRegistry) {
    await enforcePermission({
      registry: deps.permissionRegistry,
      componentId: deps.componentId ?? 'managed-tools-installer',
      category: 'install_software',
      action: `install ${artifact.id}@${artifact.version}`,
      incidentStore: deps.incidentStore,
    });
  }
  const parent = path.join(root, 'tools', key(artifact));
  input.assertWritable?.();
  await mkdir(parent, { recursive: true });
  signal.throwIfAborted();
  input.assertWritable?.();
  const staging = await mkdtemp(path.join(parent, '.staging-'));
  const payload = path.join(staging, 'payload');
  const generation = randomUUID();
  const target = path.join(parent, generation);
  const recordTemp = path.join(parent, `${generation}.json.tmp`);
  let promoted = false;
  const checkpointTaskId = `install:${input.artifact.id}:${input.artifact.version}:${input.artifact.host}`;
  const checkpointStore = deps.checkpointStore;
  let checkpointId: string | null = null;
  if (checkpointStore) {
    try {
      const record = await checkpointStore.saveCheckpoint({
        taskId: checkpointTaskId,
        executionId: generation,
        currentState: 'started',
        completedSteps: [],
        pendingSteps: ['download', 'extract', 'validate', 'promote', 'publish'],
        steps: [
          { id: 'download', title: 'download archive', status: 'pending' },
          { id: 'extract', title: 'extract archive', status: 'pending' },
          { id: 'validate', title: 'validate executable', status: 'pending' },
          { id: 'promote', title: 'promote target', status: 'pending' },
          { id: 'publish', title: 'publish record', status: 'pending' },
        ],
        requiredPermissions: [],
        outstandingRisks: [],
        retryCount: 0,
        deadline: null,
        recoveryInstructions: 'Resume install: re-download if needed, skip promoted/published side effects.',
        idempotencyKeys: {},
        sideEffects: {},
      });
      checkpointId = record.id;
    } catch {
      checkpointId = null;
    }
  }
  const reporter = createDownloadProgressReporter({
    initialPhase: 'downloading',
    throttleMs: 150,
    emit: (progress) => {
      if (signal.aborted) return;
      onProgress({
        status: progress.phase === 'installing' ? 'installing' : 'downloading',
        ...(progress.loaded > 0
          ? {
              progress: {
                loaded: progress.loaded,
                total: progress.total,
                percent: progress.percent,
              },
            }
          : {}),
        download: progress,
      });
    },
  });
  try {
    onProgress({ status: 'downloading', download: reporter.snapshot() });
    await (deps.download ?? download)({
      url: artifact.url,
      sha256: artifact.sha256,
      maxBytes: MAX_ARCHIVE_BYTES,
      targetPath: path.join(staging, 'archive'),
      signal,
      request: input.request,
      isUrlAllowed: input.isUrlAllowed,
      logger: log,
      ...reporter.callbacks,
      retry: { maxAttempts: 4 },
    });
    signal.throwIfAborted();
    reporter.setPhase('installing');
    if (checkpointStore && checkpointId) {
      await checkpointStore.markStep(checkpointId, 'download', 'done').catch(() => undefined);
    }
    await mkdir(payload);
    await (deps.extract ?? extractToolArchive)(
      path.join(staging, 'archive'),
      payload,
      artifact,
      signal,
    );
    if (checkpointStore && checkpointId) {
      await checkpointStore.markStep(checkpointId, 'extract', 'done').catch(() => undefined);
    }
    const executable = path.join(payload, ...artifact.executable.split('/'));
    if (!(await stat(executable)).isFile()) throw new Error('Tool executable missing');
    await chmod(executable, 0o755);
    if (!(await input.validate(executable)))
      throw new Error('Installed tool did not pass its version check');
    if (checkpointStore && checkpointId) {
      await checkpointStore.markStep(checkpointId, 'validate', 'done').catch(() => undefined);
    }
    signal.throwIfAborted();
    input.assertWritable?.();
    const promoteKey = 'promote-target';
    if (checkpointStore && checkpointId && await checkpointStore.hasSideEffect(checkpointId, promoteKey)) {
      // already promoted; skip duplicate side effect
    } else {
      await rename(payload, target);
      if (checkpointStore && checkpointId) {
        await checkpointStore.recordSideEffect(checkpointId, promoteKey).catch(() => undefined);
      }
    }
    if (checkpointStore && checkpointId) {
      await checkpointStore.markStep(checkpointId, 'promote', 'done').catch(() => undefined);
    }
    promoted = true;
    signal.throwIfAborted();
    input.assertWritable?.();
    const publishKey = 'publish-record';
    if (checkpointStore && checkpointId && await checkpointStore.hasSideEffect(checkpointId, publishKey)) {
      // already published; skip duplicate side effect
    } else {
      await writeFile(recordTemp, JSON.stringify({ generation, sha256: artifact.sha256 }), {
        flag: 'wx',
      }).catch(() => undefined);
      signal.throwIfAborted();
      input.assertWritable?.();
      await replaceFile(recordTemp, recordPath(root, artifact));
      if (checkpointStore && checkpointId) {
        await checkpointStore.recordSideEffect(checkpointId, publishKey).catch(() => undefined);
      }
    }
    if (checkpointStore && checkpointId) {
      await checkpointStore.markStep(checkpointId, 'publish', 'done').catch(() => undefined);
    }
    return path.join(target, ...artifact.executable.split('/'));
  } finally {
    for (const file of [staging, recordTemp, ...(!promoted ? [target] : [])]) {
      try {
        await rm(file, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      } catch {
        log.warn('Tool staging cleanup deferred', { tool: artifact.id });
      }
    }
  }
}
