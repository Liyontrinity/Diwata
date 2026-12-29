import {
  NATIVE_APP_ACTIONS,
  getNativeAppCapability,
  type NativeAppAction,
  type NativeAppAuditRecord,
  type NativeAppConfirmationApproval,
  type NativeAppConfirmationRequest,
  type NativeAppConsentRequest,
  type NativeAppControlPolicy,
  type NativeAppGrant,
} from '@cindy/mcps';
import type {
  NativeAppControlAction,
  NativeAppControlAuditRecord,
  NativeAppControlAutoApproveState,
  NativeAppControlCheckResult,
  NativeAppControlConfirmation,
  NativeAppControlConfirmationApproval,
  NativeAppControlConsent,
  NativeAppControlConsentInput,
  NativeAppControlErrorCode,
  NativeAppControlGrant,
  NativeAppControlRevokeResult,
  NativeAppControlState,
} from '../../shared/nativeAppControl.js';
import {
  optionalBoundedString,
  requireBoolean,
  requireBoundedString,
  requireObject,
  throwIpcError,
} from '../utils/ipcValidate.js';
import { createLogger } from '../logger.js';
import type { NativeAppAutoApproveController } from './nativeAppAutoApprove.js';

const log = createLogger('native-app-control-ipc');
const IPC_MAX_ID_LENGTH = 128;
const IPC_MAX_DEVICE_LENGTH = 128;
const IPC_MAX_REASON_LENGTH = 200;
const IPC_MAX_AUDIT_ENTRIES = 100;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function readId(value: unknown, name: string): string {
  const text = requireBoundedString(value, name, IPC_MAX_ID_LENGTH).trim();
  if (!text || CONTROL_CHARACTERS.test(text)) {
    throwIpcError('INVALID_PARAMS', `${name} is invalid`);
  }
  return text;
}

function readOptionalId(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined;
  return readId(value, name);
}

function readDeviceId(value: unknown): string {
  const text = requireBoundedString(value, 'deviceId', IPC_MAX_DEVICE_LENGTH).trim();
  if (!text || CONTROL_CHARACTERS.test(text)) {
    throwIpcError('INVALID_PARAMS', 'deviceId is invalid');
  }
  return text;
}

function readAction(value: unknown, name: string): NativeAppAction {
  if (typeof value !== 'string' || !NATIVE_APP_ACTIONS.includes(value as NativeAppAction)) {
    throwIpcError('INVALID_PARAMS', `${name} is not a known action`);
  }
  return value as NativeAppAction;
}

function readSupportedAction(value: unknown, name: string): NativeAppAction {
  const action = readAction(value, name);
  const capability = getNativeAppCapability('android', action);
  if (!capability || capability.support === 'unsupported') {
    throwIpcError('INVALID_PARAMS', `${name} is not supported on Android`);
  }
  return action;
}

function readConsentInput(raw: unknown): NativeAppControlConsentInput {
  const payload = requireObject(raw);
  const sessionId = readId(payload.sessionId, 'sessionId');
  const deviceId = readDeviceId(payload.deviceId);
  if (!Array.isArray(payload.actions) || payload.actions.length === 0) {
    throwIpcError('INVALID_PARAMS', 'actions must be a non-empty array');
  }
  if (payload.actions.length > NATIVE_APP_ACTIONS.length) {
    throwIpcError('INVALID_PARAMS', 'actions has too many entries');
  }
  const actions: NativeAppControlAction[] = [];
  for (const action of payload.actions) {
    const supported = readSupportedAction(action, 'actions');
    if (!actions.includes(supported)) actions.push(supported);
  }
  const reason = optionalBoundedString(payload.reason, 'reason', IPC_MAX_REASON_LENGTH);
  if (reason && CONTROL_CHARACTERS.test(reason)) {
    throwIpcError('INVALID_PARAMS', 'reason is invalid');
  }
  return {
    sessionId,
    deviceId,
    actions,
    ...(reason ? { reason: reason.trim() } : {}),
  };
}

function readRevokeInput(raw: unknown): { grantId?: string; sessionId?: string } {
  const payload = requireObject(raw);
  const grantId = readOptionalId(payload.grantId, 'grantId');
  const sessionId = readOptionalId(payload.sessionId, 'sessionId');
  if (!grantId && !sessionId) {
    throwIpcError('INVALID_PARAMS', 'grantId or sessionId is required');
  }
  return {
    ...(grantId ? { grantId } : {}),
    ...(sessionId ? { sessionId } : {}),
  };
}

function readCheckInput(raw: unknown): {
  sessionId: string;
  deviceId: string;
  action: NativeAppAction;
} {
  const payload = requireObject(raw);
  return {
    sessionId: readId(payload.sessionId, 'sessionId'),
    deviceId: readDeviceId(payload.deviceId),
    action: readAction(payload.action, 'action'),
  };
}

function toConsentView(consent: NativeAppConsentRequest): NativeAppControlConsent {
  return {
    consentId: consent.consentId,
    sessionId: consent.sessionId,
    platform: 'android',
    deviceId: consent.deviceId,
    actions: [...consent.actions],
    summary: consent.summary,
    risks: [...consent.risks],
    createdAt: consent.createdAt,
    expiresAt: consent.expiresAt,
  };
}

function toGrantView(grant: NativeAppGrant): NativeAppControlGrant {
  return {
    grantId: grant.grantId,
    sessionId: grant.sessionId,
    platform: 'android',
    deviceId: grant.deviceId,
    actions: [...grant.actions],
    grantedAt: grant.grantedAt,
    expiresAt: grant.expiresAt,
    consentId: grant.consentId,
    consentSummary: grant.consentSummary,
    approvedBy: grant.approvedBy,
  };
}

function toConfirmationView(request: NativeAppConfirmationRequest): NativeAppControlConfirmation {
  return {
    confirmationId: request.confirmationId,
    sessionId: request.sessionId,
    platform: 'android',
    deviceId: request.deviceId,
    action: request.action,
    summary: request.summary,
    createdAt: request.createdAt,
    expiresAt: request.expiresAt,
  };
}

function toConfirmationApprovalView(
  approval: NativeAppConfirmationApproval,
): NativeAppControlConfirmationApproval {
  return {
    confirmationId: approval.confirmationId,
    sessionId: approval.sessionId,
    platform: 'android',
    deviceId: approval.deviceId,
    action: approval.action,
    summary: approval.summary,
    approvedAt: approval.approvedAt,
    expiresAt: approval.expiresAt,
    approvedBy: approval.approvedBy,
  };
}

function toAuditView(record: NativeAppAuditRecord): NativeAppControlAuditRecord {
  return {
    auditId: record.auditId,
    timestamp: record.timestamp,
    event: record.event,
    decision: record.decision,
    sessionId: record.sessionId,
    platform: record.platform === 'android' ? 'android' : 'unknown',
    ...(record.deviceId !== undefined ? { deviceId: record.deviceId } : {}),
    ...(record.action ? { action: record.action } : {}),
    ...(record.actions ? { actions: [...record.actions] } : {}),
    ...(record.tier ? { tier: record.tier } : {}),
    ...(record.reasonCode ? { reasonCode: record.reasonCode as NativeAppControlErrorCode } : {}),
    ...(record.grantId ? { grantId: record.grantId } : {}),
    ...(record.confirmationId ? { confirmationId: record.confirmationId } : {}),
    ...(record.approvedBy ? { approvedBy: record.approvedBy } : {}),
    ...(record.target !== undefined ? { target: record.target } : {}),
    ...(record.durationMs !== undefined ? { durationMs: record.durationMs } : {}),
  };
}

function rethrowPolicyError(operation: string, err: unknown): never {
  const message = err instanceof Error ? err.message : '';
  if (message.includes('consent request is missing')) {
    throwIpcError('NOT_FOUND', 'Consent request is missing, expired, or already granted.');
  }
  if (message.includes('confirmation request is missing')) {
    throwIpcError('NOT_FOUND', 'Confirmation request is missing, expired, or already resolved.');
  }
  if (message.includes('grant limit')) {
    throwIpcError('PRECONDITION_FAILED', 'Grant limit reached. Revoke an existing grant first.');
  }
  log.warn('Native app control policy rejected request', { operation, code: 'PRECONDITION_FAILED' });
  throwIpcError('PRECONDITION_FAILED', 'The native app control request could not be applied.');
}

export function createNativeAppControlIpcHandlers(
  policy: NativeAppControlPolicy,
  autoApprove: NativeAppAutoApproveController,
) {
  const assertOwnerSession = (sessionId: string, operation: string): void => {
    if (!autoApprove.isOwnerSession(sessionId)) {
      throwIpcError('PERMISSION_DENIED', `Only the owner session can ${operation}.`);
    }
  };

  return {
    state(rawSessionId?: unknown): NativeAppControlState {
      const sessionId = readId(rawSessionId, 'sessionId');
      assertOwnerSession(sessionId, 'read native app control state');
      autoApprove.runOnce(sessionId);
      return {
        consents: policy.listPendingConsents(sessionId).map(toConsentView),
        grants: policy.listGrants(sessionId).map(toGrantView),
        confirmations: policy.listPendingConfirmations(sessionId).map(toConfirmationView),
        audit: policy.listAudit({ sessionId, limit: IPC_MAX_AUDIT_ENTRIES }).map(toAuditView),
        autoApprove: autoApprove.readState(sessionId),
      };
    },

    requestConsent(raw: unknown): NativeAppControlConsent {
      const input = readConsentInput(raw);
      assertOwnerSession(input.sessionId, 'request consent');
      try {
        return toConsentView(
          policy.requestConsent({
            sessionId: input.sessionId,
            platform: 'android',
            deviceId: input.deviceId,
            actions: input.actions,
            ...(input.reason ? { reason: input.reason } : {}),
          }),
        );
      } catch (err) {
        rethrowPolicyError('requestConsent', err);
      }
    },

    grantConsent(rawConsentId: unknown): NativeAppControlGrant {
      const consentId = readId(rawConsentId, 'consentId');
      const consent = policy.getConsent(consentId);
      if (!consent) {
        throwIpcError('NOT_FOUND', 'Consent request is missing, expired, or already granted.');
      }
      assertOwnerSession(consent.sessionId, 'grant consent');
      try {
        return toGrantView(policy.grantConsent(consentId));
      } catch (err) {
        rethrowPolicyError('grantConsent', err);
      }
    },

    denyConsent(rawConsentId: unknown): boolean {
      const consentId = readId(rawConsentId, 'consentId');
      const consent = policy.getConsent(consentId);
      if (!consent) {
        throwIpcError('NOT_FOUND', 'Consent request is missing, expired, or already resolved.');
      }
      assertOwnerSession(consent.sessionId, 'deny consent');
      if (!policy.denyConsent(consentId)) {
        throwIpcError('NOT_FOUND', 'Consent request is missing, expired, or already resolved.');
      }
      return true;
    },

    revokeConsent(raw: unknown): NativeAppControlRevokeResult {
      const input = readRevokeInput(raw);
      if (input.grantId) {
        if (!input.sessionId) {
          throwIpcError('INVALID_PARAMS', 'sessionId is required when revoking a grant');
        }
        assertOwnerSession(input.sessionId, 'revoke a grant');
        const grant = policy.listGrants().find((entry) => entry.grantId === input.grantId);
        if (!grant) {
          throwIpcError('NOT_FOUND', 'Grant is missing, expired, or already revoked.');
        }
        if (grant.sessionId !== input.sessionId) {
          throwIpcError('PERMISSION_DENIED', 'The grant belongs to another session.');
        }
        const removed = policy.revokeGrant(input.grantId) ? 1 : 0;
        if (!removed) {
          throwIpcError('NOT_FOUND', 'Grant is missing, expired, or already revoked.');
        }
        return { revoked: true, removed };
      }
      if (!input.sessionId) {
        throwIpcError('INVALID_PARAMS', 'grantId or sessionId is required');
      }
      assertOwnerSession(input.sessionId, 'revoke session grants');
      const removed = policy.revokeSession(input.sessionId);
      return { revoked: removed > 0, removed };
    },

    checkConsent(raw: unknown): NativeAppControlCheckResult {
      const input = readCheckInput(raw);
      assertOwnerSession(input.sessionId, 'check consent');
      const capability = getNativeAppCapability('android', input.action);
      if (!capability || capability.support === 'unsupported') {
        return { allowed: false, reason: 'UNSUPPORTED_ACTION' };
      }
      const grant = policy.checkConsent({
        sessionId: input.sessionId,
        platform: 'android',
        deviceId: input.deviceId,
        action: input.action,
      });
      return grant
        ? { allowed: true, grant: toGrantView(grant) }
        : { allowed: false, reason: 'CONSENT_REQUIRED' };
    },

    approveConfirmation(rawConfirmationId: unknown): NativeAppControlConfirmationApproval {
      const confirmationId = readId(rawConfirmationId, 'confirmationId');
      const request = policy.getConfirmation(confirmationId);
      if (!request) {
        throwIpcError('NOT_FOUND', 'Confirmation request is missing, expired, or already resolved.');
      }
      assertOwnerSession(request.sessionId, 'approve a confirmation request');
      try {
        return toConfirmationApprovalView(policy.approveConfirmation(confirmationId));
      } catch (err) {
        rethrowPolicyError('approveConfirmation', err);
      }
    },

    denyConfirmation(rawConfirmationId: unknown): boolean {
      const confirmationId = readId(rawConfirmationId, 'confirmationId');
      const request = policy.getConfirmation(confirmationId);
      if (!request) {
        throwIpcError('NOT_FOUND', 'Confirmation request is missing, expired, or already resolved.');
      }
      assertOwnerSession(request.sessionId, 'deny a confirmation request');
      if (!policy.denyConfirmation(confirmationId)) {
        throwIpcError('NOT_FOUND', 'Confirmation request is missing, expired, or already resolved.');
      }
      return true;
    },

    setAutoApprove(
      rawSessionId: unknown,
      rawEnabled: unknown,
    ): NativeAppControlAutoApproveState {
      const sessionId = readId(rawSessionId, 'sessionId');
      assertOwnerSession(sessionId, 'change auto-approve');
      const enabled = requireBoolean(rawEnabled, 'enabled');
      try {
        const state = autoApprove.setEnabled(enabled, sessionId);
        if (state.enabled) autoApprove.runOnce(sessionId);
        return state;
      } catch (err) {
        rethrowPolicyError('setAutoApprove', err);
      }
    },
  };
}
