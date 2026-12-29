import { describe, expect, it, vi } from 'vitest';
import { NativeAppControlPolicy } from '@cindy/mcps';
import { createNativeAppAutoApprove } from '../native-app-control/nativeAppAutoApprove.js';

describe('native app control auto-approve incident routing', () => {
  it('records an incident when enable is rejected for lack of owner session', () => {
    const recordIncident = vi.fn();
    let settings = { autoApproveRequests: false, autoApproveUntil: null as number | null };
    const policy = new NativeAppControlPolicy();
    const controller = createNativeAppAutoApprove({
      policy,
      readSettings: () => ({ ...settings }),
      writeSettings: (patch) => { settings = { ...settings, ...patch }; },
      now: () => 5_000_000,
      recordIncident,
    });

    const state = controller.setEnabled(true, 'unknown-session');
    expect(state.enabled).toBe(false);
    expect(recordIncident).toHaveBeenCalledTimes(1);
    expect(recordIncident).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'P2', affectedComponents: ['native-app-control-auto-approve'] }),
    );
  });

  it('does not record an incident when enable succeeds', () => {
    const recordIncident = vi.fn();
    let settings = { autoApproveRequests: false, autoApproveUntil: null as number | null };
    const policy = new NativeAppControlPolicy();
    const controller = createNativeAppAutoApprove({
      policy,
      readSettings: () => ({ ...settings }),
      writeSettings: (patch) => { settings = { ...settings, ...patch }; },
      now: () => 5_000_000,
      recordIncident,
    });
    controller.noteOwnerSession('owner', true);
    const state = controller.setEnabled(true, 'owner');
    expect(state.enabled).toBe(true);
    expect(recordIncident).not.toHaveBeenCalled();
  });
});
