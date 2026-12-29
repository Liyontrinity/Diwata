import type { NativeAppControlPolicy } from '@cindy/mcps';
import type { NativeAppControlAutoApproveState } from '../../shared/nativeAppControl.js';
import { createLogger } from '../logger.js';

const log = createLogger('native-app-auto-approve');

export const NATIVE_APP_AUTO_APPROVE_WINDOW_MS = 15 * 60 * 1_000;
export const NATIVE_APP_AUTO_APPROVE_SCHEDULER_INTERVAL_MS = 1_000;

export interface NativeAppAutoApproveSettings {
  autoApproveRequests: boolean;
  autoApproveUntil: number | null;
}

export interface NativeAppAutoApproveRunResult {
  granted: number;
  approved: number;
}

export interface NativeAppAutoApproveController {
  readState(sessionId?: string): NativeAppControlAutoApproveState;
  setEnabled(enabled: boolean, sessionId?: string): NativeAppControlAutoApproveState;
  noteOwnerSession(sessionId: string, isOwner: boolean): void;
  isOwnerSession(sessionId: string): boolean;
  runOnce(sessionId?: string): NativeAppAutoApproveRunResult;
}

export function createNativeAppAutoApprove(deps: {
  policy: NativeAppControlPolicy;
  readSettings: () => NativeAppAutoApproveSettings;
  writeSettings: (patch: Partial<NativeAppAutoApproveSettings>) => void;
  now?: () => number;
  windowMs?: number;
  isOwnerSession?: (sessionId: string) => boolean;
  recordIncident?: (incident: {
    severity: 'P0' | 'P1' | 'P2' | 'P3' | 'P4';
    affectedComponents: string[];
    evidence: string[];
    rootCause: string;
    mitigation: string;
    permanentFix: string;
    prevention: string;
  }) => void | Promise<unknown>;
}): NativeAppAutoApproveController {
  const now = deps.now ?? (() => Date.now());
  const windowMs = Math.max(1, deps.windowMs ?? NATIVE_APP_AUTO_APPROVE_WINDOW_MS);
  const windowMinutes = Math.max(1, Math.round(windowMs / 60_000));
  const ownerSessions = new Set<string>();
  let autoApproveOwnerSessionId: string | null = null;

  function isOwnerSession(sessionId: string): boolean {
    if (ownerSessions.has(sessionId)) return true;
    return deps.isOwnerSession?.(sessionId) === true;
  }

  function readState(sessionId?: string): NativeAppControlAutoApproveState {
    let settings: NativeAppAutoApproveSettings;
    try {
      settings = deps.readSettings();
    } catch {
      return { enabled: false, expiresAt: null, windowMinutes };
    }
    const active =
      settings.autoApproveRequests === true &&
      typeof settings.autoApproveUntil === 'number' &&
      Number.isFinite(settings.autoApproveUntil) &&
      now() < settings.autoApproveUntil;
    if (!active) {
      return { enabled: false, expiresAt: null, windowMinutes };
    }
    if (
      sessionId !== undefined &&
      autoApproveOwnerSessionId !== null &&
      sessionId !== autoApproveOwnerSessionId
    ) {
      return { enabled: false, expiresAt: null, windowMinutes };
    }
    if (sessionId !== undefined && autoApproveOwnerSessionId === null) {
      return { enabled: false, expiresAt: null, windowMinutes };
    }
    return {
      enabled: true,
      expiresAt: settings.autoApproveUntil,
      windowMinutes,
    };
  }

  function resolveOwnerForEnable(sessionId: string | undefined): string | null {
    if (sessionId && isOwnerSession(sessionId)) return sessionId;
    if (sessionId) return null;
    const owners = [...ownerSessions];
    if (owners.length === 1) return owners[0];
    return null;
  }

  function setEnabled(enabled: boolean, sessionId?: string): NativeAppControlAutoApproveState {
    if (enabled) {
      const owner = resolveOwnerForEnable(sessionId);
      if (owner === null) {
        log.warn('native app control auto-approve enable rejected: no trustworthy owner session', {});
        if (deps.recordIncident) {
          void Promise.resolve(deps.recordIncident({
            severity: 'P2',
            affectedComponents: ['native-app-control-auto-approve'],
            evidence: ['enable requested without a trustworthy owner session'],
            rootCause: 'no trustworthy owner session available',
            mitigation: 'enable rejected; no grant changed',
            permanentFix: 'require a verified owner session before enabling',
            prevention: 'verify owner session identity before auto-approve',
          })).catch(() => undefined);
        }
        return readState();
      }
      autoApproveOwnerSessionId = owner;
      deps.writeSettings({
        autoApproveRequests: true,
        autoApproveUntil: now() + windowMs,
      });
    } else {
      autoApproveOwnerSessionId = null;
      deps.writeSettings({ autoApproveRequests: false, autoApproveUntil: null });
    }
    const state = readState();
    log.info('native app control auto-approve changed', {
      enabled: state.enabled,
      windowMinutes,
    });
    return state;
  }

  function noteOwnerSession(sessionId: string, isOwner: boolean): void {
    if (!sessionId) return;
    if (isOwner) ownerSessions.add(sessionId);
    else {
      ownerSessions.delete(sessionId);
      if (autoApproveOwnerSessionId === sessionId) autoApproveOwnerSessionId = null;
    }
  }

  function runOnce(sessionId?: string): NativeAppAutoApproveRunResult {
    if (!readState().enabled) return { granted: 0, approved: 0 };
    let target: string | null;
    if (sessionId !== undefined) {
      if (!isOwnerSession(sessionId)) return { granted: 0, approved: 0 };
      if (autoApproveOwnerSessionId !== null && sessionId !== autoApproveOwnerSessionId) {
        return { granted: 0, approved: 0 };
      }
      target = sessionId;
    } else {
      target = autoApproveOwnerSessionId;
    }
    if (target === null || !isOwnerSession(target)) return { granted: 0, approved: 0 };
    const result = deps.policy.autoApprovePending({
      approvedBy: 'auto-approve',
      isOwnerSession: (candidate) => candidate === target && isOwnerSession(candidate),
    });
    if (result.granted > 0 || result.approved > 0) {
      log.info('native app control auto-approved pending requests', {
        granted: result.granted,
        approved: result.approved,
      });
    }
    return result;
  }

  return { readState, setEnabled, noteOwnerSession, isOwnerSession, runOnce };
}

export function startNativeAppAutoApproveScheduler(
  controller: NativeAppAutoApproveController,
  intervalMs = NATIVE_APP_AUTO_APPROVE_SCHEDULER_INTERVAL_MS,
): () => void {
  const timer = setInterval(() => {
    try {
      controller.runOnce();
    } catch {
      return;
    }
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
