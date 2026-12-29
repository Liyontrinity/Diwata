import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NativeAppControlPolicy } from '@cindy/mcps';

const mocks = vi.hoisted(() => ({
  handle: vi.fn(),
  removeHandler: vi.fn(),
  guard: vi.fn(),
}));

vi.mock('electron', () => ({
  ipcMain: { handle: mocks.handle, removeHandler: mocks.removeHandler },
}));
vi.mock('../mcp-integrations/android.js', () => ({ nativeAppControl: {}, nativeAppAutoApprove: {} }));
vi.mock('../security/trustedAppRenderer.js', () => ({
  assertTrustedAppRendererEvent: mocks.guard,
}));

import { NATIVE_APP_CONTROL_CHANNELS } from '../../shared/nativeAppControl.js';
import { createNativeAppAutoApprove } from '../native-app-control/nativeAppAutoApprove.js';
import { registerNativeAppControlIpc } from '../native-app-control/nativeAppControlIpc.js';

type IpcHandler = (event: unknown, ...args: unknown[]) => unknown;

function setup() {
  let now = 1_000_000;
  let sequence = 0;
  let settings = { autoApproveRequests: false, autoApproveUntil: null as number | null };
  const policy = new NativeAppControlPolicy({
    now: () => now,
    idFactory: (prefix) => `${prefix}_ipc_${++sequence}`,
  });
  const autoApprove = createNativeAppAutoApprove({
    policy,
    readSettings: () => ({ ...settings }),
    writeSettings: (patch) => {
      settings = { ...settings, ...patch };
    },
    now: () => now,
  });
  registerNativeAppControlIpc(policy, autoApprove);
  const handlers = new Map<string, IpcHandler>(
    mocks.handle.mock.calls.map(([channel, handler]) => [channel as string, handler as IpcHandler]),
  );
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);
  return {
    policy,
    autoApprove,
    handlers,
    call,
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('native app control IPC boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('rejects untrusted senders before touching the consent policy', () => {
    mocks.guard.mockImplementation(() => {
      throw new Error('[PERMISSION_DENIED]');
    });
    const { call } = setup();

    expect(() => call(NATIVE_APP_CONTROL_CHANNELS.state)).toThrow('[PERMISSION_DENIED]');
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
        sessionId: 'session-1',
        deviceId: 'emulator-5554',
        actions: ['tap'],
      }),
    ).toThrow('[PERMISSION_DENIED]');
    expect(mocks.guard).toHaveBeenCalled();
  });

  it('rejects malformed consent payloads with controlled errors', () => {
    const { call } = setup();

    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
        sessionId: 'session-1',
        deviceId: 'emulator-5554',
        actions: ['drop_table'],
      }),
    ).toThrow('[INVALID_PARAMS]');
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
        sessionId: 'x'.repeat(129),
        deviceId: 'emulator-5554',
        actions: ['tap'],
      }),
    ).toThrow('[INVALID_PARAMS]');
    expect(() => call(NATIVE_APP_CONTROL_CHANNELS.grantConsent, '')).toThrow('[INVALID_PARAMS]');
    expect(() => call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, {})).toThrow('[INVALID_PARAMS]');
  });

  it('scopes grants to session, device, and action, then revokes and audits them', () => {
    const { autoApprove, call } = setup();
    autoApprove.noteOwnerSession('session-ipc', true);
    const consent = call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId: 'session-ipc',
      deviceId: 'emulator-5554',
      actions: ['tap', 'swipe'],
      reason: 'Open the settings screen',
    }) as {
      consentId: string;
      sessionId: string;
      deviceId: string;
      actions: string[];
      summary: string;
      risks: string[];
    };
    expect(consent.sessionId).toBe('session-ipc');
    expect(consent.deviceId).toBe('emulator-5554');
    expect(consent.actions).toEqual(['tap', 'swipe']);
    expect(consent.summary).toContain('session "session-ipc"');
    expect(consent.summary).toContain('emulator-5554');
    expect(consent.risks.length).toBeGreaterThan(0);

    const stateWithConsent = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-ipc') as {
      consents: Array<{ consentId: string }>;
    };
    expect(stateWithConsent.consents.map((entry) => entry.consentId)).toEqual([consent.consentId]);

    const grant = call(NATIVE_APP_CONTROL_CHANNELS.grantConsent, consent.consentId) as {
      grantId: string;
      sessionId: string;
      deviceId: string;
      actions: string[];
    };
    expect(grant.sessionId).toBe('session-ipc');
    expect(grant.deviceId).toBe('emulator-5554');
    expect(grant.actions).toEqual(['tap', 'swipe']);

    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.checkConsent, {
        sessionId: 'session-ipc',
        deviceId: 'emulator-5554',
        action: 'tap',
      }),
    ).toMatchObject({ allowed: true, grant: { grantId: grant.grantId } });
    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.checkConsent, {
        sessionId: 'session-ipc',
        deviceId: 'other-device',
        action: 'tap',
      }),
    ).toEqual({ allowed: false, reason: 'CONSENT_REQUIRED' });
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.checkConsent, {
        sessionId: 'other-session',
        deviceId: 'emulator-5554',
        action: 'tap',
      }),
    ).toThrow('[PERMISSION_DENIED]');
    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.checkConsent, {
        sessionId: 'session-ipc',
        deviceId: 'emulator-5554',
        action: 'input_text',
      }),
    ).toEqual({ allowed: false, reason: 'CONSENT_REQUIRED' });

    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, {
        sessionId: 'session-ipc',
        grantId: grant.grantId,
      }),
    ).toEqual({ revoked: true, removed: 1 });
    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.checkConsent, {
        sessionId: 'session-ipc',
        deviceId: 'emulator-5554',
        action: 'tap',
      }),
    ).toEqual({ allowed: false, reason: 'CONSENT_REQUIRED' });
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, {
        sessionId: 'session-ipc',
        grantId: grant.grantId,
      }),
    ).toThrow('[NOT_FOUND]');

    const state = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-ipc') as {
      grants: unknown[];
      audit: Array<{ event: string; decision: string; sessionId: string }>;
    };
    expect(state.grants).toEqual([]);
    expect(state.audit.map((entry) => [entry.event, entry.decision])).toEqual([
      ['grant', 'allowed'],
      ['revoke', 'revoked'],
    ]);
    expect(state.audit.every((entry) => entry.sessionId === 'session-ipc')).toBe(true);
  });

  it('revokes a whole session and its pending requests', () => {
    const { autoApprove, call } = setup();
    autoApprove.noteOwnerSession('session-revoke', true);
    const consent = call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId: 'session-revoke',
      deviceId: 'emulator-5554',
      actions: ['tap'],
    }) as { consentId: string };
    call(NATIVE_APP_CONTROL_CHANNELS.grantConsent, consent.consentId);
    call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId: 'session-revoke',
      deviceId: 'emulator-5554',
      actions: ['swipe'],
    });

    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, { sessionId: 'session-revoke' }),
    ).toMatchObject({ revoked: true });
    const state = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-revoke') as {
      consents: unknown[];
      grants: unknown[];
      audit: Array<{ event: string; decision: string }>;
    };
    expect(state.consents).toEqual([]);
    expect(state.grants).toEqual([]);
    expect(state.audit.at(-1)).toMatchObject({ event: 'revoke', decision: 'revoked' });
  });

  it('requires a separate one-use confirmation for sensitive actions', async () => {
    const { policy, autoApprove, call } = setup();
    const sessionId = 'session-sensitive';
    const deviceId = 'emulator-5554';
    autoApprove.noteOwnerSession(sessionId, true);
    const consent = call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId,
      deviceId,
      actions: ['input_text'],
    }) as { consentId: string };
    call(NATIVE_APP_CONTROL_CHANNELS.grantConsent, consent.consentId);

    const request = {
      sessionId,
      platform: 'android' as const,
      deviceId,
      action: 'input_text' as const,
      args: { text: 'top-secret-value' },
      osPermission: 'not-applicable' as const,
    };
    const denied = await policy.execute(request, () => 'sent');
    expect(denied).toMatchObject({
      ok: false,
      errorCode: 'CONFIRMATION_REQUIRED',
      confirmation: { action: 'input_text' },
    });
    if (denied.ok || !denied.confirmation) throw new Error('expected confirmation request');

    const state = call(NATIVE_APP_CONTROL_CHANNELS.state, sessionId) as {
      confirmations: Array<{ confirmationId: string; summary: string }>;
    };
    expect(state.confirmations.map((entry) => entry.confirmationId)).toEqual([
      denied.confirmation.confirmationId,
    ]);
    expect(JSON.stringify(state)).not.toContain('top-secret-value');

    call(NATIVE_APP_CONTROL_CHANNELS.approveConfirmation, denied.confirmation.confirmationId);
    const allowed = await policy.execute(request, () => 'sent');
    expect(allowed).toMatchObject({ ok: true, result: 'sent' });
    const reused = await policy.execute(request, () => 'sent again');
    expect(reused).toMatchObject({ ok: false, errorCode: 'CONFIRMATION_REQUIRED' });
    if (reused.ok || !reused.confirmation) throw new Error('expected new confirmation request');

    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.denyConfirmation, reused.confirmation!.confirmationId),
    ).toBe(true);
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.denyConfirmation, reused.confirmation!.confirmationId),
    ).toThrow('[NOT_FOUND]');
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.approveConfirmation, 'confirm_missing'),
    ).toThrow('[NOT_FOUND]');
  });

  it('denies confirmation approval for sessions that the host has not marked as owner', async () => {
    const { policy, autoApprove, call } = setup();
    const sessionId = 'session-non-owner';
    const deviceId = 'emulator-5554';
    const consent = policy.requestConsent({
      sessionId,
      platform: 'android',
      deviceId,
      actions: ['input_text'],
    });
    policy.grantConsent(consent.consentId);
    const request = {
      sessionId,
      platform: 'android' as const,
      deviceId,
      action: 'input_text' as const,
      args: { text: 'private-value' },
      osPermission: 'not-applicable' as const,
    };
    const denied = await policy.execute(request, () => 'typed');
    if (denied.ok || !denied.confirmation) throw new Error('expected confirmation request');
    const confirmationId = denied.confirmation.confirmationId;

    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.approveConfirmation, confirmationId),
    ).toThrow('[PERMISSION_DENIED]');
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.denyConfirmation, confirmationId),
    ).toThrow('[PERMISSION_DENIED]');
    expect(policy.getConfirmation(confirmationId)).toBeDefined();
    expect(policy.listAudit({ sessionId })).not.toContainEqual(
      expect.objectContaining({ event: 'confirmation', decision: 'allowed' }),
    );

    autoApprove.noteOwnerSession(sessionId, true);
    autoApprove.noteOwnerSession(sessionId, false);
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.approveConfirmation, confirmationId),
    ).toThrow('[PERMISSION_DENIED]');

    autoApprove.noteOwnerSession(sessionId, true);
    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.approveConfirmation, confirmationId),
    ).toMatchObject({ confirmationId, sessionId, approvedBy: 'user' });
    await expect(policy.execute(request, () => 'typed')).resolves.toMatchObject({
      ok: true,
      result: 'typed',
    });
  });

  it('rejects spoofed, stale, and cross-session consent and revocation IPC actions', () => {
    const { policy, autoApprove, call } = setup();
    autoApprove.noteOwnerSession('session-a', true);
    autoApprove.noteOwnerSession('session-b', true);
    autoApprove.noteOwnerSession('session-stale', true);
    autoApprove.noteOwnerSession('session-stale', false);

    expect(() => call(NATIVE_APP_CONTROL_CHANNELS.state)).toThrow('[INVALID_PARAMS]');
    for (const sessionId of ['session-guest', 'session-stale']) {
      expect(() =>
        call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
          sessionId,
          deviceId: 'emulator-5554',
          actions: ['tap'],
        }),
      ).toThrow('[PERMISSION_DENIED]');
      expect(() => call(NATIVE_APP_CONTROL_CHANNELS.state, sessionId)).toThrow(
        '[PERMISSION_DENIED]',
      );
      expect(() =>
        call(NATIVE_APP_CONTROL_CHANNELS.checkConsent, {
          sessionId,
          deviceId: 'emulator-5554',
          action: 'tap',
        }),
      ).toThrow('[PERMISSION_DENIED]');
      expect(() =>
        call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, { sessionId }),
      ).toThrow('[PERMISSION_DENIED]');
    }
    expect(policy.listPendingConsents()).toEqual([]);

    const guestConsent = policy.requestConsent({
      sessionId: 'session-guest',
      platform: 'android',
      deviceId: 'emulator-5554',
      actions: ['tap'],
    });
    expect(() => call(NATIVE_APP_CONTROL_CHANNELS.grantConsent, guestConsent.consentId)).toThrow(
      '[PERMISSION_DENIED]',
    );
    expect(() => call(NATIVE_APP_CONTROL_CHANNELS.denyConsent, guestConsent.consentId)).toThrow(
      '[PERMISSION_DENIED]',
    );
    expect(policy.getConsent(guestConsent.consentId)).toBeDefined();

    const createGrant = (sessionId: string) => {
      const consent = call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
        sessionId,
        deviceId: 'emulator-5554',
        actions: ['tap'],
      }) as { consentId: string };
      return call(NATIVE_APP_CONTROL_CHANNELS.grantConsent, consent.consentId) as {
        grantId: string;
        sessionId: string;
      };
    };
    const grantA = createGrant('session-a');
    const grantB = createGrant('session-b');
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, {
        sessionId: 'session-a',
        grantId: grantB.grantId,
      }),
    ).toThrow('[PERMISSION_DENIED]');
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, { grantId: grantB.grantId }),
    ).toThrow('[INVALID_PARAMS]');
    expect(policy.listGrants('session-b')).toHaveLength(1);
    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, {
        sessionId: 'session-a',
        grantId: grantA.grantId,
      }),
    ).toEqual({ revoked: true, removed: 1 });
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, {
        sessionId: 'session-a',
        grantId: 'grant_missing',
      }),
    ).toThrow('[NOT_FOUND]');

    const denyTarget = call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId: 'session-a',
      deviceId: 'emulator-5554',
      actions: ['swipe'],
    }) as { consentId: string };
    expect(call(NATIVE_APP_CONTROL_CHANNELS.denyConsent, denyTarget.consentId)).toBe(true);
    expect(
      call(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, { sessionId: 'session-b' }),
    ).toMatchObject({ revoked: true });
    expect(policy.listGrants()).toEqual([]);
  });

  it('auto-approves only owner session requests, keeps audit records, and stops at once when turned off', async () => {
    const { policy, autoApprove, call, now, advance } = setup();
    autoApprove.noteOwnerSession('session-auto', true);
    autoApprove.noteOwnerSession('session-other', false);

    const ownerConsent = call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId: 'session-auto',
      deviceId: 'emulator-5554',
      actions: ['tap'],
    }) as { consentId: string };
    const guestConsent = policy.requestConsent({
      sessionId: 'session-other',
      platform: 'android',
      deviceId: 'emulator-5554',
      actions: ['tap'],
    });
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
        sessionId: 'session-other',
        deviceId: 'emulator-5554',
        actions: ['tap'],
      }),
    ).toThrow('[PERMISSION_DENIED]');

    const initial = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-auto') as {
      autoApprove: { enabled: boolean; expiresAt: number | null; windowMinutes: number };
      consents: unknown[];
    };
    expect(initial.autoApprove).toMatchObject({
      enabled: false,
      expiresAt: null,
      windowMinutes: 15,
    });
    expect(initial.consents).toHaveLength(1);

    const enabled = call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, 'session-auto', true) as {
      enabled: boolean;
      expiresAt: number | null;
    };
    expect(enabled).toEqual({
      enabled: true,
      expiresAt: now() + 15 * 60 * 1_000,
      windowMinutes: 15,
    });

    const autoState = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-auto') as {
      consents: unknown[];
      grants: Array<{ approvedBy: string; actions: string[] }>;
      audit: Array<{ event: string; decision: string; approvedBy?: string }>;
    };
    expect(autoState.consents).toEqual([]);
    expect(autoState.grants).toEqual([
      expect.objectContaining({ approvedBy: 'auto-approve', actions: ['tap'] }),
    ]);
    expect(autoState.audit).toContainEqual(
      expect.objectContaining({ event: 'grant', decision: 'allowed', approvedBy: 'auto-approve' }),
    );
    expect(policy.getConsent(ownerConsent.consentId)).toBeUndefined();

    expect(policy.getConsent(guestConsent.consentId)).toBeDefined();
    expect(policy.listGrants('session-other')).toEqual([]);
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-other'),
    ).toThrow('[PERMISSION_DENIED]');

    call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId: 'session-auto',
      deviceId: 'emulator-5554',
      actions: ['input_text'],
    });
    call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-auto');
    const sensitiveRequest = {
      sessionId: 'session-auto',
      platform: 'android' as const,
      deviceId: 'emulator-5554',
      action: 'input_text' as const,
      args: { text: 'top-secret-value' },
      osPermission: 'not-applicable' as const,
    };
    const needsConfirmation = await policy.execute(sensitiveRequest, () => 'typed');
    expect(needsConfirmation).toMatchObject({ ok: false, errorCode: 'CONFIRMATION_REQUIRED' });

    const afterConfirmState = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-auto') as {
      confirmations: unknown[];
      audit: Array<{ event: string; decision: string; approvedBy?: string }>;
    };
    expect(afterConfirmState.confirmations).toEqual([]);
    expect(afterConfirmState.audit).toContainEqual(
      expect.objectContaining({
        event: 'confirmation',
        decision: 'allowed',
        approvedBy: 'auto-approve',
      }),
    );
    expect(JSON.stringify(afterConfirmState)).not.toContain('top-secret-value');
    await expect(policy.execute(sensitiveRequest, () => 'typed')).resolves.toMatchObject({
      ok: true,
      result: 'typed',
    });

    const grantsBeforeOff = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-auto') as {
      grants: Array<{ grantId: string }>;
      audit: Array<{ event: string; decision: string; approvedBy?: string }>;
    };
    expect(grantsBeforeOff.grants).toHaveLength(2);
    expect(grantsBeforeOff.audit.map((entry) => [entry.event, entry.decision])).toEqual([
      ['grant', 'allowed'],
      ['grant', 'allowed'],
      ['action', 'denied'],
      ['confirmation', 'allowed'],
      ['action', 'allowed'],
    ]);
    expect(
      grantsBeforeOff.audit.filter((entry) => entry.approvedBy).map((entry) => entry.approvedBy),
    ).toEqual(['auto-approve', 'auto-approve', 'auto-approve']);

    const disabled = call(
      NATIVE_APP_CONTROL_CHANNELS.setAutoApprove,
      'session-auto',
      false,
    ) as {
      enabled: boolean;
      expiresAt: number | null;
    };
    expect(disabled).toMatchObject({ enabled: false, expiresAt: null });

    call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId: 'session-auto',
      deviceId: 'emulator-5554',
      actions: ['swipe'],
    });
    const afterOff = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-auto') as {
      consents: unknown[];
      grants: Array<{ grantId: string }>;
      autoApprove: { enabled: boolean };
    };
    expect(afterOff.autoApprove.enabled).toBe(false);
    expect(afterOff.consents).toHaveLength(1);
    expect(afterOff.grants.map((grant) => grant.grantId)).toEqual(
      grantsBeforeOff.grants.map((grant) => grant.grantId),
    );

    call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, 'session-auto', true);
    advance(15 * 60 * 1_000);
    call(NATIVE_APP_CONTROL_CHANNELS.requestConsent, {
      sessionId: 'session-auto',
      deviceId: 'emulator-5554',
      actions: ['observe'],
    });
    const expired = call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-auto') as {
      consents: unknown[];
      autoApprove: { enabled: boolean };
    };
    expect(expired.autoApprove.enabled).toBe(false);
    expect(expired.consents).toHaveLength(1);
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, 'session-auto', 'yes'),
    ).toThrow('[INVALID_PARAMS]');
  });

  it('guards auto-approve toggling with host-verified owner session identity', () => {
    const { policy, autoApprove, call } = setup();
    autoApprove.noteOwnerSession('session-owner', true);
    autoApprove.noteOwnerSession('session-other-owner', true);
    autoApprove.noteOwnerSession('session-stale', true);
    autoApprove.noteOwnerSession('session-stale', false);

    const pendingOther = policy.requestConsent({
      sessionId: 'session-other-owner',
      platform: 'android',
      deviceId: 'emulator-5554',
      actions: ['tap'],
    });

    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, 'session-guest', true),
    ).toThrow('[PERMISSION_DENIED]');
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, 'session-stale', true),
    ).toThrow('[PERMISSION_DENIED]');
    expect(() => call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, undefined, true)).toThrow(
      '[INVALID_PARAMS]',
    );
    expect(autoApprove.readState().enabled).toBe(false);

    const enabled = call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, 'session-owner', true) as {
      enabled: boolean;
    };
    expect(enabled.enabled).toBe(true);
    expect(policy.getConsent(pendingOther.consentId)).toBeDefined();
    expect(policy.listGrants('session-other-owner')).toEqual([]);

    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, 'session-guest', false),
    ).toThrow('[PERMISSION_DENIED]');
    expect(autoApprove.readState().enabled).toBe(true);

    autoApprove.noteOwnerSession('session-owner', false);
    expect(() =>
      call(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, 'session-owner', false),
    ).toThrow('[PERMISSION_DENIED]');
    expect(() => call(NATIVE_APP_CONTROL_CHANNELS.state, 'session-owner')).toThrow(
      '[PERMISSION_DENIED]',
    );
    expect(autoApprove.readState().enabled).toBe(true);
  });
});
