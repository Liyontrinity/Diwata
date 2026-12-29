import { describe, expect, it, vi } from 'vitest';
import { NativeAppControlPolicy } from '@cindy/mcps';
import { createNativeAppAutoApprove } from '../native-app-control/nativeAppAutoApprove.js';

function createHarness(options: { windowMs?: number } = {}) {
  let now = 5_000_000;
  let sequence = 0;
  let settings = { autoApproveRequests: false, autoApproveUntil: null as number | null };
  const policy = new NativeAppControlPolicy({
    now: () => now,
    idFactory: (prefix) => `${prefix}_auto_${++sequence}`,
  });
  const controller = createNativeAppAutoApprove({
    policy,
    readSettings: () => ({ ...settings }),
    writeSettings: (patch) => {
      settings = { ...settings, ...patch };
    },
    now: () => now,
    windowMs: options.windowMs ?? 60_000,
  });
  const requestConsent = (
    sessionId: string,
    actions: Array<'tap' | 'swipe' | 'input_text'>,
  ) =>
    policy.requestConsent({
      sessionId,
      platform: 'android',
      deviceId: 'emulator-5554',
      actions,
    });
  return {
    policy,
    controller,
    requestConsent,
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('native app control auto-approve', () => {
  it('is off by default and grants nothing until opted in', async () => {
    const harness = createHarness();
    harness.controller.noteOwnerSession('session-owner', true);
    const pending = harness.requestConsent('session-owner', ['tap']);

    expect(harness.controller.readState()).toEqual({
      enabled: false,
      expiresAt: null,
      windowMinutes: 1,
    });
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 0, approved: 0 });
    expect(harness.policy.getConsent(pending.consentId)).toMatchObject({
      consentId: pending.consentId,
    });
    expect(harness.policy.listGrants('session-owner')).toEqual([]);
    expect(harness.policy.listAudit()).toEqual([]);

    const denied = await harness.policy.execute(
      {
        sessionId: 'session-owner',
        platform: 'android',
        deviceId: 'emulator-5554',
        action: 'tap',
        args: { x: 1, y: 2 },
        osPermission: 'not-applicable',
      },
      () => 'tapped',
    );
    expect(denied).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(harness.policy.listAudit({ sessionId: 'session-owner' })).toContainEqual(
      expect.objectContaining({
        event: 'action',
        decision: 'denied',
        reasonCode: 'CONSENT_REQUIRED',
      }),
    );

    const grant = harness.policy.grantConsent(pending.consentId);
    expect(grant.approvedBy).toBe('user');
    expect(harness.policy.listAudit({ sessionId: 'session-owner' })).toContainEqual(
      expect.objectContaining({ event: 'grant', decision: 'allowed', approvedBy: 'user' }),
    );
  });

  it('grants pending consents and approves sensitive confirmations for owner sessions only', async () => {
    const harness = createHarness();
    harness.controller.noteOwnerSession('session-owner', true);
    harness.controller.noteOwnerSession('session-guest', false);
    harness.controller.setEnabled(true);

    harness.requestConsent('session-owner', ['tap']);
    const guestConsent = harness.requestConsent('session-guest', ['tap']);
    expect(harness.controller.runOnce()).toEqual({ granted: 1, approved: 0 });
    expect(harness.policy.listGrants('session-owner')).toMatchObject([
      { sessionId: 'session-owner', actions: ['tap'], approvedBy: 'auto-approve' },
    ]);
    expect(harness.policy.listGrants('session-guest')).toEqual([]);
    expect(harness.policy.getConsent(guestConsent.consentId)).toBeDefined();

    harness.requestConsent('session-owner', ['input_text']);
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 1, approved: 0 });
    const sensitiveRequest = {
      sessionId: 'session-owner',
      platform: 'android' as const,
      deviceId: 'emulator-5554',
      action: 'input_text' as const,
      args: { text: 'top-secret-value' },
      osPermission: 'not-applicable' as const,
    };
    const needsConfirmation = await harness.policy.execute(sensitiveRequest, () => 'typed');
    expect(needsConfirmation).toMatchObject({
      ok: false,
      errorCode: 'CONFIRMATION_REQUIRED',
    });
    expect(harness.policy.listPendingConfirmations('session-owner')).toHaveLength(1);

    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 0, approved: 1 });
    expect(harness.policy.listPendingConfirmations('session-owner')).toEqual([]);

    const executed = await harness.policy.execute(sensitiveRequest, () => 'typed');
    expect(executed).toMatchObject({ ok: true, result: 'typed' });

    const audit = harness.policy.listAudit({ sessionId: 'session-owner' });
    expect(audit).toEqual([
      expect.objectContaining({ event: 'grant', decision: 'allowed', approvedBy: 'auto-approve' }),
      expect.objectContaining({ event: 'grant', decision: 'allowed', approvedBy: 'auto-approve' }),
      expect.objectContaining({
        event: 'action',
        decision: 'denied',
        reasonCode: 'CONFIRMATION_REQUIRED',
      }),
      expect.objectContaining({
        event: 'confirmation',
        decision: 'allowed',
        approvedBy: 'auto-approve',
      }),
      expect.objectContaining({ event: 'action', decision: 'allowed' }),
    ]);
    expect(JSON.stringify(audit)).not.toContain('top-secret-value');
  });

  it('stops auto approvals when the time window ends', () => {
    const harness = createHarness({ windowMs: 60_000 });
    harness.controller.noteOwnerSession('session-owner', true);
    harness.controller.setEnabled(true);
    const expiresAt = harness.controller.readState().expiresAt;

    harness.advance(59_999);
    expect(harness.controller.readState()).toMatchObject({ enabled: true, expiresAt });
    harness.requestConsent('session-owner', ['tap']);
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 1, approved: 0 });

    harness.advance(1);
    expect(harness.controller.readState()).toEqual({
      enabled: false,
      expiresAt: null,
      windowMinutes: 1,
    });
    const lateConsent = harness.requestConsent('session-owner', ['swipe']);
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 0, approved: 0 });
    expect(harness.policy.getConsent(lateConsent.consentId)).toBeDefined();
    expect(harness.policy.listGrants('session-owner')).toHaveLength(1);
    expect(harness.policy.listAudit({ sessionId: 'session-owner' })).not.toContainEqual(
      expect.objectContaining({ event: 'revoke' }),
    );
  });

  it('stops new auto approvals at once when turned off and keeps existing grants and audit', () => {
    const harness = createHarness();
    harness.controller.noteOwnerSession('session-owner', true);
    harness.controller.setEnabled(true);
    harness.requestConsent('session-owner', ['tap']);
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 1, approved: 0 });
    const grantsBeforeOff = harness.policy.listGrants('session-owner');
    const auditBeforeOff = harness.policy.listAudit({ sessionId: 'session-owner' });

    const disabled = harness.controller.setEnabled(false);
    expect(disabled).toEqual({ enabled: false, expiresAt: null, windowMinutes: 1 });

    const lateConsent = harness.requestConsent('session-owner', ['swipe']);
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 0, approved: 0 });
    expect(harness.policy.getConsent(lateConsent.consentId)).toBeDefined();
    expect(harness.policy.listGrants('session-owner')).toEqual(grantsBeforeOff);
    expect(harness.policy.listAudit({ sessionId: 'session-owner' })).toEqual(auditBeforeOff);
  });

  it('stops execution at once when a grant is revoked while the auto-approve window is open', async () => {
    const harness = createHarness();
    harness.controller.noteOwnerSession('session-owner', true);
    harness.controller.setEnabled(true);
    harness.requestConsent('session-owner', ['tap']);
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 1, approved: 0 });
    const grant = harness.policy.listGrants('session-owner')[0];
    expect(harness.policy.revokeGrant(grant.grantId)).toBe(true);
    const run = vi.fn(async () => 'tapped');
    const denied = await harness.policy.execute(
      {
        sessionId: 'session-owner',
        platform: 'android',
        deviceId: 'emulator-5554',
        action: 'tap',
        args: {},
        osPermission: 'not-applicable',
      },
      run,
    );
    expect(denied).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(run).not.toHaveBeenCalled();
    expect(harness.policy.listGrants('session-owner')).toEqual([]);
  });

  it('denies unknown sessions and clears owner status when the host session closes', () => {
    const harness = createHarness();
    expect(harness.controller.isOwnerSession('session-owner')).toBe(false);
    expect(harness.controller.isOwnerSession('session-missing')).toBe(false);
    harness.controller.noteOwnerSession('session-owner', true);
    expect(harness.controller.isOwnerSession('session-owner')).toBe(true);
    harness.controller.noteOwnerSession('session-owner', false);
    expect(harness.controller.isOwnerSession('session-owner')).toBe(false);
  });

  it('treats a session that is no longer owned as not eligible', () => {
    const harness = createHarness();
    harness.controller.noteOwnerSession('session-owner', true);
    harness.controller.setEnabled(true);
    harness.requestConsent('session-owner', ['tap']);
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 1, approved: 0 });

    harness.controller.noteOwnerSession('session-owner', false);
    const relayed = harness.requestConsent('session-owner', ['swipe']);
    expect(harness.controller.runOnce('session-owner')).toEqual({ granted: 0, approved: 0 });
    expect(harness.policy.getConsent(relayed.consentId)).toBeDefined();
  });
});
