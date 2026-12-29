import type { CheckpointRecord, CheckpointStore } from '../checkpoint-resume/checkpointStore.js';
import type { HealthReport } from '../health/startupHealth.js';
import type { IncidentStore } from '../incident-management/incidentStore.js';
import type { PermissionCategory, PermissionRegistry } from '../permission-registry/permissionRegistry.js';
import type { MemoryStore } from '../memory/memoryStore.js';

export interface RecoveryFlowOptions {
  checkpointStore: CheckpointStore;
  incidentStore?: IncidentStore | null;
  permissionRegistry?: PermissionRegistry | null;
  memoryStore?: MemoryStore | null;
  startupReport?: HealthReport | null;
  componentId?: string;
  permissionExpiry?: Record<string, number>;
  now?: () => number;
}

export interface RecoveryResult {
  status: 'resumed' | 'blocked' | 'aborted' | 'not_found' | 'already_recovered';
  reason?: string;
  checkpoint: CheckpointRecord | null;
  incidentId?: string;
  sideEffectRan: boolean;
  degraded: boolean;
}

function buildResumeContext(record: CheckpointRecord): Record<string, unknown> {
  return {
    taskId: record.taskId,
    executionId: record.executionId,
    currentState: record.currentState,
    completedSteps: record.completedSteps,
    pendingSteps: record.pendingSteps,
    lastVerifiedResult: record.lastVerifiedResult,
    retryCount: record.retryCount,
  };
}

async function recordIncident(
  incidentStore: IncidentStore | null | undefined,
  severity: 'P0' | 'P1' | 'P2' | 'P3' | 'P4',
  record: CheckpointRecord | null,
  reason: string,
): Promise<string | undefined> {
  if (!incidentStore) return undefined;
  try {
    const inc = await incidentStore.createIncident({
      severity,
      affectedComponents: ['recovery-flow'],
      evidence: [reason, record ? JSON.stringify(buildResumeContext(record)) : 'no checkpoint'],
      rootCause: reason,
      mitigation: 'recovery blocked; no side effect ran',
      permanentFix: 'restore permission or fix startup failure',
      prevention: 'recovery flow enforcement',
      status: 'open',
    });
    return inc.incidentId;
  } catch {
    return undefined;
  }
}

export async function runRecovery(
  options: RecoveryFlowOptions,
  taskId: string,
  executionId: string,
  sideEffectKey: string,
  effect: () => Promise<void>,
  verify: () => boolean | Promise<boolean>,
): Promise<RecoveryResult> {
  const now = options.now ?? (() => Date.now());
  const degraded = options.startupReport?.overall === 'degraded';
  const componentId = options.componentId ?? 'recovery-flow';

  // Fatal startup failure aborts recovery entirely.
  if (options.startupReport && options.startupReport.overall === 'failed') {
    const incidentId = await recordIncident(options.incidentStore, 'P1', null, 'fatal startup health failure');
    return { status: 'aborted', reason: 'fatal_startup', checkpoint: null, incidentId, sideEffectRan: false, degraded: false };
  }

  const record = await options.checkpointStore.getCheckpoint(taskId, executionId);
  if (!record) {
    return { status: 'not_found', reason: 'checkpoint_not_found', checkpoint: null, sideEffectRan: false, degraded };
  }

  // Permission check: recovery must go through the registry.
  if (options.permissionRegistry) {
    const categories: PermissionCategory[] = ['read_local_files', 'write_local_files'];
    for (const cat of categories) {
      const decision = options.permissionRegistry.decide(componentId, cat);
      if (decision.status !== 'allowed') {
        const incidentId = await recordIncident(options.incidentStore, 'P2', record, `permission denied: ${cat}`);
        return { status: 'blocked', reason: `permission_denied:${cat}`, checkpoint: record, incidentId, sideEffectRan: false, degraded };
      }
    }
  }

  // Expiry check.
  if (options.permissionExpiry) {
    const nowMs = now();
    for (const [cat, expiry] of Object.entries(options.permissionExpiry)) {
      if (nowMs > expiry) {
        const incidentId = await recordIncident(options.incidentStore, 'P2', record, `permission expired: ${cat}`);
        return { status: 'blocked', reason: `permission_expired:${cat}`, checkpoint: record, incidentId, sideEffectRan: false, degraded };
      }
    }
  }

  // Required permissions from checkpoint must still be allowed (revocation).
  if (options.permissionRegistry) {
    for (const cat of record.requiredPermissions) {
      if (!(options.permissionRegistry as any).isAllowed?.(componentId, cat as PermissionCategory)) {
        // fallback: decide
        const d = options.permissionRegistry.decide(componentId, cat as PermissionCategory);
        if (d.status !== 'allowed') {
          const incidentId = await recordIncident(options.incidentStore, 'P2', record, `permission revoked: ${cat}`);
          return { status: 'blocked', reason: `permission_revoked:${cat}`, checkpoint: record, incidentId, sideEffectRan: false, degraded };
        }
      }
    }
  }

  // Idempotency: if side effect already recorded, skip.
  const effectiveKey = record.idempotencyKeys[sideEffectKey] ?? sideEffectKey;
  if (record.sideEffects[effectiveKey] === true) {
    // record recovery in memory store (audit trail)
    if (options.memoryStore) {
      await options.memoryStore.put({
        kind: 'semantic',
        content: { type: 'recovery', taskId, executionId, status: 'already_recovered' },
        tags: ['recovery', taskId],
        source: 'recovery-flow',
        sourceType: 'system-inference',
        originalReference: record.id,
        confidence: 1,
        evidenceStatus: 'supported',
      });
    }
    return { status: 'already_recovered', checkpoint: record, sideEffectRan: false, degraded };
  }

  // Check if it landed without record.
  let landedBefore = false;
  try {
    landedBefore = await verify();
  } catch {
    landedBefore = false;
  }
  if (landedBefore) {
    await options.checkpointStore.recordSideEffect(record.id, effectiveKey);
    if (options.memoryStore) {
      await options.memoryStore.put({
        kind: 'semantic',
        content: { type: 'recovery', taskId, executionId, status: 'already_landed' },
        tags: ['recovery', taskId],
        source: 'recovery-flow',
        sourceType: 'system-inference',
        originalReference: record.id,
        confidence: 1,
        evidenceStatus: 'supported',
      });
    }
    return { status: 'already_recovered', checkpoint: record, sideEffectRan: false, degraded };
  }

  // Run effect once.
  await effect();
  let landedAfter = false;
  try {
    landedAfter = await verify();
  } catch {
    landedAfter = false;
  }
  if (!landedAfter) {
    const incidentId = await recordIncident(options.incidentStore, 'P2', record, 'recovery side effect did not land');
    return { status: 'blocked', reason: 'side_effect_not_landed', checkpoint: record, incidentId, sideEffectRan: false, degraded };
  }
  await options.checkpointStore.recordSideEffect(record.id, effectiveKey);
  if (record.idempotencyKeys[sideEffectKey] === undefined) {
    // store key mapping via checkpoint? recordSideEffect only sets sideEffects; idempotencyKeys set separately not available. Accept.
  }
  if (options.memoryStore) {
    await options.memoryStore.put({
      kind: 'semantic',
      content: { type: 'recovery', taskId, executionId, status: 'resumed' },
      tags: ['recovery', taskId],
      source: 'recovery-flow',
      sourceType: 'system-inference',
      originalReference: record.id,
      confidence: 1,
      evidenceStatus: 'supported',
    });
  }
  const refreshed = (await options.checkpointStore.getCheckpoint(taskId, executionId)) ?? record;
  return { status: 'resumed', checkpoint: refreshed, sideEffectRan: true, degraded };
}
