import { describe, expect, it } from 'vitest';
import { NativeAppControlPolicy } from '@cindy/mcps';
import { createNativeAppAutoApprove } from '../native-app-control/nativeAppAutoApprove.js';

function createHarness() {
  let now = 5_000_000;
  let sequence = 0;
  let settings = { autoApproveRequests: false, autoApproveUntil: null as number | null };
  const policy = new NativeAppControlPolicy({ now: () => now, idFactory: (prefix) => `${prefix}_x_${++sequence}` });
  const controller = createNativeAppAutoApprove({ policy, readSettings: () => ({ ...settings }), writeSettings: (patch) => { settings = { ...settings, ...patch }; }, now: () => now });
  const requestConsent = (sessionId: string) => policy.requestConsent({ sessionId, platform: 'android', deviceId: 'emulator-5554', actions: ['tap'] });
  return { policy, controller, requestConsent, now: () => now };
}

describe('native app control auto-approve cross-session scoping', () => {
  it('does not promote a second owner session during the first owner window', () => {
    const h = createHarness();
    h.controller.noteOwnerSession('session-a', true);
    h.controller.noteOwnerSession('session-b', true);
    const pendingA = h.requestConsent('session-a');
    const pendingB = h.requestConsent('session-b');

    const enabled = h.controller.setEnabled(true, 'session-a');
    expect(enabled.enabled).toBe(true);

    expect(h.controller.runOnce()).toEqual({ granted: 1, approved: 0 });
    expect(h.policy.getConsent(pendingB.consentId)).toBeDefined();
    expect(h.policy.listGrants('session-b')).toEqual([]);

    expect(h.controller.runOnce('session-b')).toEqual({ granted: 0, approved: 0 });
    expect(h.policy.getConsent(pendingB.consentId)).toBeDefined();
    expect(h.policy.getConsent(pendingA.consentId)).toBeUndefined();
    expect(h.policy.listGrants('session-a')).toHaveLength(1);
  });

  it('stops promotion for the enabling owner after it loses ownership', () => {
    const h = createHarness();
    h.controller.noteOwnerSession('session-a', true);
    h.controller.setEnabled(true, 'session-a');
    h.requestConsent('session-a');
    expect(h.controller.runOnce('session-a')).toEqual({ granted: 1, approved: 0 });

    h.controller.noteOwnerSession('session-a', false);
    const later = h.requestConsent('session-a');
    expect(h.controller.runOnce('session-a')).toEqual({ granted: 0, approved: 0 });
    expect(h.policy.getConsent(later.consentId)).toBeDefined();
  });

  it('allows a different owner to start its own window after the first closes', () => {
    const h = createHarness();
    h.controller.noteOwnerSession('session-a', true);
    h.controller.noteOwnerSession('session-b', true);
    h.controller.setEnabled(true, 'session-a');
    h.controller.setEnabled(false);
    h.controller.noteOwnerSession('session-a', false);

    const pendingB = h.requestConsent('session-b');
    h.controller.setEnabled(true, 'session-b');
    expect(h.controller.runOnce('session-b')).toEqual({ granted: 1, approved: 0 });
    expect(h.policy.getConsent(pendingB.consentId)).toBeUndefined();
  });
});
