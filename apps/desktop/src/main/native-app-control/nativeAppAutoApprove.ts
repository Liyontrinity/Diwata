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
  readState(): NativeAppControlAutoApproveState;
  setEnabled(enabled: boolean): NativeAppControlAutoApproveState;
  noteOwnerSession(sessionId: string, isOwner: boolean): void;
  runOnce(sessionId?: string): NativeAppAutoApproveRunResult;
}

export function createNativeAppAutoApprove(deps: {
  policy: NativeAppControlPolicy;
  readSettings: () => NativeAppAutoApproveSettings;
  writeSettings: (patch: Partial<NativeAppAutoApproveSettings>) => void;
  now?: () => number;
  windowMs?: number;
  isOwnerSession?: (sessionId: string) => boolean;
}): NativeAppAutoApproveController {
  const now = deps.now ?? (() => Date.now());
  const windowMs = Math.max(1, deps.windowMs ?? NATIVE_APP_AUTO_APPROVE_WINDOW_MS);
  const windowMinutes = Math.max(1, Math.round(windowMs / 60_000));
  const ownerSessions = new Set<string>();

  function isOwnerSession(sessionId: string): boolean {
    if (ownerSessions.has(sessionId)) return true;
    return deps.isOwnerSession?.(sessionId) === true;
  }

  function readState(): NativeAppControlAutoApproveState {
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
    return {
      enabled: active,
      expiresAt: active ? settings.autoApproveUntil : null,
      windowMinutes,
    };
  }

  function setEnabled(enabled: boolean): NativeAppControlAutoApproveState {
    deps.writeSettings(
      enabled
        ? { autoApproveRequests: true, autoApproveUntil: now() + windowMs }
        : { autoApproveRequests: false, autoApproveUntil: null },
    );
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
    else ownerSessions.delete(sessionId);
  }

  function runOnce(sessionId?: string): NativeAppAutoApproveRunResult {
    if (!readState().enabled) return { granted: 0, approved: 0 };
    const result = deps.policy.autoApprovePending({
      approvedBy: 'auto-approve',
      isOwnerSession: (candidate) =>
        (sessionId === undefined || candidate === sessionId) && isOwnerSession(candidate),
    });
    if (result.granted > 0 || result.approved > 0) {
      log.info('native app control auto-approved pending requests', {
        granted: result.granted,
        approved: result.approved,
      });
    }
    return result;
  }

  return { readState, setEnabled, noteOwnerSession, runOnce };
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
