import { describe, expect, it, vi } from 'vitest';
import {
  getNativeAppCapability,
  listNativeAppCapabilities,
  NativeAppControlPolicy,
  type NativeAppControlPolicyOptions,
} from './native-app-control.js';

function makePolicy(options: NativeAppControlPolicyOptions = {}) {
  let counter = 0;
  let now = 1_000_000;
  const policy = new NativeAppControlPolicy({
    now: () => now,
    idFactory: (prefix) => `${prefix}_${++counter}`,
    ...options,
  });
  return {
    policy,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

async function grantActions(
  policy: NativeAppControlPolicy,
  input: {
    sessionId?: string;
    platform?: 'android' | 'macos' | 'ios';
    deviceId?: string;
    actions: Array<'observe' | 'launch_app' | 'tap' | 'swipe' | 'input_text' | 'press_key' | 'scroll'>;
  },
) {
  const consent = policy.requestConsent({
    sessionId: input.sessionId ?? 'session-1',
    platform: input.platform ?? 'android',
    deviceId: input.deviceId ?? 'device-1',
    actions: input.actions,
  });
  return policy.grantConsent(consent.consentId);
}

describe('native app control capability registry', () => {
  it('models platform, permission, and action differences', () => {
    expect(getNativeAppCapability('android', 'launch_app')).toMatchObject({
      support: 'supported',
      requiredOsPermissions: [],
    });
    expect(getNativeAppCapability('android', 'launch_app')?.tier({})).toBe('sensitive');
    expect(getNativeAppCapability('android', 'press_key')?.tier({ key: 'POWER' })).toBe('sensitive');
    expect(getNativeAppCapability('android', 'press_key')?.tier({ key: 'HOME' })).toBe('control');
    expect(getNativeAppCapability('android', 'observe')?.tier({})).toBe('control');
    expect(getNativeAppCapability('macos', 'observe')?.requiredOsPermissions).toEqual(['screen-recording']);
    expect(getNativeAppCapability('macos', 'tap')?.requiredOsPermissions).toEqual(['accessibility']);
    expect(getNativeAppCapability('windows', 'tap')).toMatchObject({
      support: 'supported',
      requiredOsPermissions: [],
    });
    expect(getNativeAppCapability('linux', 'tap')?.support).toBe('conditional');
    expect(getNativeAppCapability('ios', 'tap')).toMatchObject({
      support: 'unsupported',
      unsupportedReason: 'ios_app_sandbox_blocks_cross_app_control',
    });
    expect(getNativeAppCapability('ios', 'launch_app')?.support).toBe('unsupported');
    expect(getNativeAppCapability('harmonyos', 'tap')?.support).toBe('unsupported');
    expect(listNativeAppCapabilities('android')).toHaveLength(7);
    expect(listNativeAppCapabilities('ios').every((entry) => entry.support === 'unsupported')).toBe(true);
  });
});

describe('native app control policy', () => {
  it('fails closed without explicit consent and records an auditable decision', async () => {
    const { policy } = makePolicy();
    const run = vi.fn(async () => 'tapped');
    const denied = await policy.execute(
      {
        sessionId: 'session-1',
        platform: 'android',
        deviceId: 'device-1',
        action: 'tap',
        args: { x: 10, y: 20 },
      },
      run,
    );

    expect(denied).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    if (denied.ok) throw new Error('expected denial');
    expect(run).not.toHaveBeenCalled();
    expect(denied.consent?.actions).toEqual(['tap']);
    expect(denied.consent?.summary).toContain('tap the screen');
    expect(denied.consent?.summary).toContain('you can revoke it');

    const grant = policy.grantConsent(denied.consent!.consentId);
    const allowed = await policy.execute(
      {
        sessionId: 'session-1',
        platform: 'android',
        deviceId: 'device-1',
        action: 'tap',
        args: { x: 10, y: 20 },
      },
      run,
    );

    expect(allowed).toMatchObject({ ok: true, result: 'tapped', grantId: grant.grantId });
    expect(run).toHaveBeenCalledTimes(1);
    const audit = policy.listAudit({ sessionId: 'session-1' });
    expect(audit.map((record) => [record.event, record.decision])).toEqual([
      ['action', 'denied'],
      ['grant', 'allowed'],
      ['action', 'allowed'],
    ]);
    expect(audit[0]).toMatchObject({ reasonCode: 'CONSENT_REQUIRED', action: 'tap' });
    expect(audit[1]).toMatchObject({ event: 'grant', decision: 'allowed', approvedBy: 'user' });
    expect(audit[2]).toMatchObject({ action: 'tap', target: 'coordinates' });
  });

  it('scopes grants by session, platform, device, and action', async () => {
    const { policy } = makePolicy();
    await grantActions(policy, { actions: ['tap'] });
    const run = vi.fn(async () => 'ok');

    const otherDevice = await policy.execute(
      { sessionId: 'session-1', platform: 'android', deviceId: 'device-2', action: 'tap', args: {} },
      run,
    );
    const otherAction = await policy.execute(
      { sessionId: 'session-1', platform: 'android', deviceId: 'device-1', action: 'swipe', args: {} },
      run,
    );
    const otherSession = await policy.execute(
      { sessionId: 'session-2', platform: 'android', deviceId: 'device-1', action: 'tap', args: {} },
      run,
    );

    expect(otherDevice).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(otherAction).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(otherSession).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(run).not.toHaveBeenCalled();
  });

  it('requires a session before any action can run', async () => {
    const { policy } = makePolicy();
    const run = vi.fn(async () => 'ok');
    const result = await policy.execute(
      { sessionId: ' ', platform: 'android', deviceId: 'device-1', action: 'tap', args: {} },
      run,
    );
    expect(result).toMatchObject({ ok: false, errorCode: 'SESSION_REQUIRED' });
    expect(run).not.toHaveBeenCalled();
    expect(policy.listGrants()).toEqual([]);
  });

  it('revokes grants and pending requests immediately', async () => {
    const { policy } = makePolicy();
    const grant = await grantActions(policy, { actions: ['tap', 'swipe'] });
    const run = vi.fn(async () => 'ok');

    expect(policy.revokeGrant(grant.grantId, 'session-1')).toBe(true);
    expect(policy.revokeGrant(grant.grantId)).toBe(false);
    const afterRevoke = await policy.execute(
      { sessionId: 'session-1', platform: 'android', deviceId: 'device-1', action: 'tap', args: {} },
      run,
    );
    expect(afterRevoke).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(run).not.toHaveBeenCalled();

    const pending = policy.requestConsent({
      sessionId: 'session-3',
      platform: 'android',
      deviceId: 'device-1',
      actions: ['observe'],
    });
    expect(policy.revokeSession('session-3')).toBeGreaterThan(0);
    expect(policy.getConsent(pending.consentId)).toBeUndefined();
    expect(policy.listGrants('session-3')).toEqual([]);
    expect(
      policy.listAudit({ sessionId: 'session-1' }).find((record) => record.event === 'revoke'),
    ).toMatchObject({
      event: 'revoke',
      decision: 'revoked',
      grantId: grant.grantId,
      actions: ['tap', 'swipe'],
    });
  });

  it('requires single-use confirmation for sensitive actions and binds it to the exact request', async () => {
    const { policy } = makePolicy();
    await grantActions(policy, { actions: ['input_text'] });
    const run = vi.fn(async (value: string) => value);
    const args = { text: 'secret-value' };
    const request = {
      sessionId: 'session-1',
      platform: 'android' as const,
      deviceId: 'device-1',
      action: 'input_text' as const,
      args,
    };

    const first = await policy.execute(request, () => run('done'));
    expect(first).toMatchObject({ ok: false, errorCode: 'CONFIRMATION_REQUIRED' });
    if (first.ok) throw new Error('expected confirmation denial');
    expect(run).not.toHaveBeenCalled();
    expect(first.confirmation?.summary).toContain('type text into the focused field');
    expect(first.confirmation?.summary).not.toContain('secret-value');
    expect(JSON.stringify(policy.listAudit())).not.toContain('secret-value');

    policy.approveConfirmation(first.confirmation!.confirmationId);
    const changedArgs = await policy.execute(
      { ...request, args: { text: 'different-value' } },
      () => run('changed'),
    );
    expect(changedArgs).toMatchObject({ ok: false, errorCode: 'CONFIRMATION_REQUIRED' });

    const approved = await policy.execute(request, () => run('done'));
    expect(approved).toMatchObject({
      ok: true,
      result: 'done',
      confirmationId: first.confirmation!.confirmationId,
    });
    expect(run).toHaveBeenCalledTimes(1);

    const reused = await policy.execute(request, () => run('again'));
    expect(reused).toMatchObject({ ok: false, errorCode: 'CONFIRMATION_REQUIRED' });
    expect(run).toHaveBeenCalledTimes(1);
    const actionAudit = policy.listAudit().filter((record) => record.event === 'action');
    expect(actionAudit.find((record) => record.decision === 'allowed')).toMatchObject({
      decision: 'allowed',
      action: 'input_text',
      target: 'redacted-text',
      confirmationId: first.confirmation!.confirmationId,
    });
    expect(actionAudit.at(-1)).toMatchObject({
      decision: 'denied',
      reasonCode: 'CONFIRMATION_REQUIRED',
      action: 'input_text',
    });
    expect(JSON.stringify(actionAudit)).not.toContain('secret-value');
  });

  it('supports a host confirmation callback that can approve or refuse a sensitive action', async () => {
    const { policy } = makePolicy();
    await grantActions(policy, { actions: ['launch_app'] });
    const decisions = [false, true];
    const callback = vi.fn(async () => decisions.shift() ?? false);
    const run = vi.fn(async () => 'launched');
    const request = {
      sessionId: 'session-1',
      platform: 'android' as const,
      deviceId: 'device-1',
      action: 'launch_app' as const,
      args: { package: 'com.example.app' },
      requestUserConfirmation: callback,
    };

    const refused = await policy.execute(request, run);
    expect(refused).toMatchObject({ ok: false, errorCode: 'CONFIRMATION_REQUIRED' });
    expect(run).not.toHaveBeenCalled();
    expect(callback).toHaveBeenCalledTimes(1);

    const allowed = await policy.execute(request, run);
    expect(allowed).toMatchObject({ ok: true, result: 'launched' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('stops an in-flight confirmation when the grant is revoked before execution', async () => {
    const { policy } = makePolicy();
    const grant = await grantActions(policy, { actions: ['input_text'] });
    const run = vi.fn(async () => 'typed');
    const result = await policy.execute(
      {
        sessionId: 'session-1',
        platform: 'android',
        deviceId: 'device-1',
        action: 'input_text',
        args: { text: 'secret-value' },
        requestUserConfirmation: async () => {
          policy.revokeGrant(grant.grantId);
          return true;
        },
      },
      run,
    );
    expect(result).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(run).not.toHaveBeenCalled();
    expect(policy.listAudit().at(-1)).toMatchObject({
      event: 'action',
      decision: 'denied',
      reasonCode: 'CONSENT_REQUIRED',
    });
  });

  it('stops an in-flight confirmation when the grant expires before execution', async () => {
    const { policy, advance } = makePolicy({ grantTtlMs: 1_000 });
    await grantActions(policy, { actions: ['input_text'] });
    const run = vi.fn(async () => 'typed');
    const result = await policy.execute(
      {
        sessionId: 'session-1',
        platform: 'android',
        deviceId: 'device-1',
        action: 'input_text',
        args: { text: 'secret-value' },
        requestUserConfirmation: async () => {
          advance(1_001);
          return true;
        },
      },
      run,
    );
    expect(result).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(run).not.toHaveBeenCalled();
  });

  it('fails closed when OS permissions are missing and never claims a bypass', async () => {
    const { policy } = makePolicy();
    await grantActions(policy, { platform: 'macos', deviceId: 'mac-1', actions: ['observe'] });
    const run = vi.fn(async () => 'observed');
    const base = {
      sessionId: 'session-1',
      platform: 'macos' as const,
      deviceId: 'mac-1',
      action: 'observe' as const,
      args: {},
    };

    const missing = await policy.execute({ ...base, osPermission: 'missing' }, run);
    expect(missing).toMatchObject({ ok: false, errorCode: 'OS_PERMISSION_REQUIRED' });
    if (missing.ok) throw new Error('expected permission denial');
    expect(missing.message).toContain('screen-recording');
    expect(missing.message).toContain('does not bypass OS permissions');
    expect(run).not.toHaveBeenCalled();

    const granted = await policy.execute({ ...base, osPermission: 'granted' }, run);
    expect(granted).toMatchObject({ ok: true, result: 'observed' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('rejects unsupported platforms before creating consent or running', async () => {
    const { policy } = makePolicy();
    const run = vi.fn(async () => 'never');
    const result = await policy.execute(
      { sessionId: 'session-1', platform: 'ios', deviceId: 'phone-1', action: 'tap', args: {} },
      run,
    );
    expect(result).toMatchObject({ ok: false, errorCode: 'CAPABILITY_UNSUPPORTED' });
    if (result.ok) throw new Error('expected unsupported denial');
    expect(result.message).toContain('ios_app_sandbox_blocks_cross_app_control');
    expect(result.consent).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
    expect(policy.listGrants()).toEqual([]);
  });

  it('expires grants, removes old audit records, and caps active grants', async () => {
    const { policy, advance } = makePolicy({ maxAuditEntries: 2, maxGrants: 1, grantTtlMs: 1_000 });
    const grant = await grantActions(policy, { actions: ['tap', 'swipe'] });
    const secondConsent = policy.requestConsent({
      sessionId: 'session-1',
      platform: 'android',
      deviceId: 'device-1',
      actions: ['observe'],
    });
    expect(() => policy.grantConsent(secondConsent.consentId)).toThrow(/grant limit/);

    const run = vi.fn(async () => 'ok');
    await policy.execute(
      { sessionId: 'session-1', platform: 'android', deviceId: 'device-1', action: 'swipe', args: {} },
      run,
    );
    await policy.execute(
      { sessionId: 'session-1', platform: 'android', deviceId: 'device-1', action: 'swipe', args: {} },
      run,
    );
    expect(run).toHaveBeenCalledTimes(2);
    expect(policy.listAudit()).toHaveLength(2);

    advance(1_001);
    const expired = await policy.execute(
      { sessionId: 'session-1', platform: 'android', deviceId: 'device-1', action: 'swipe', args: {} },
      run,
    );
    expect(expired).toMatchObject({ ok: false, errorCode: 'CONSENT_REQUIRED' });
    expect(policy.listGrants('session-1')).toEqual([]);
    expect(policy.listAudit().at(-1)).toMatchObject({
      event: 'action',
      decision: 'denied',
      reasonCode: 'CONSENT_REQUIRED',
    });
    expect(grant.grantId).toBeTruthy();
  });

  it('records execution failures without running outside the audit boundary', async () => {
    const { policy } = makePolicy();
    await grantActions(policy, { actions: ['tap'] });
    const failed = await policy.execute(
      { sessionId: 'session-1', platform: 'android', deviceId: 'device-1', action: 'tap', args: {} },
      async () => {
        throw new Error('adb failed with secret details');
      },
    );
    expect(failed).toMatchObject({ ok: false, errorCode: 'EXECUTION_FAILED' });
    if (failed.ok) throw new Error('expected failure');
    expect(failed.message).not.toContain('secret details');
    expect(policy.listAudit().at(-1)).toMatchObject({
      event: 'action',
      decision: 'failed',
      reasonCode: 'EXECUTION_FAILED',
    });
  });
});
