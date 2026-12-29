// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  NativeAppControlAuditRecord,
  NativeAppControlAutoApproveState,
  NativeAppControlConfirmation,
  NativeAppControlConsent,
  NativeAppControlGrant,
  NativeAppControlState,
} from '../../../shared/nativeAppControl';
import { NATIVE_APP_CONTROL_POLL_INTERVAL_MS, NativeAppControlPanel } from '../native-app-control/NativeAppControlPanel';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

const consent: NativeAppControlConsent = {
  consentId: 'consent_1',
  sessionId: 'session-1',
  platform: 'android',
  deviceId: 'emulator-5554',
  actions: ['tap', 'swipe'],
  summary: 'Allow Cindy to tap and swipe',
  risks: ['adb_authorized_device_required', 'power_key_requires_confirmation'],
  createdAt: 1_000,
  expiresAt: 9_999_999_999_999,
};

const confirmation: NativeAppControlConfirmation = {
  confirmationId: 'confirmation_1',
  sessionId: 'session-1',
  platform: 'android',
  deviceId: 'emulator-5554',
  action: 'input_text',
  summary: 'Type text in the active field',
  createdAt: 1_000,
  expiresAt: 9_999_999_999_999,
};

const grant: NativeAppControlGrant = {
  grantId: 'grant_1',
  sessionId: 'session-1',
  platform: 'android',
  deviceId: 'emulator-5554',
  actions: ['tap', 'swipe'],
  grantedAt: 1_000,
  expiresAt: 9_999_999_999_999,
  consentId: 'consent_1',
  consentSummary: 'Allow Cindy to tap and swipe',
  approvedBy: 'auto-approve',
};

const audit: NativeAppControlAuditRecord[] = [
  {
    auditId: 'audit_1',
    timestamp: 1_000,
    event: 'grant',
    decision: 'allowed',
    sessionId: 'session-1',
    platform: 'android',
    deviceId: 'emulator-5554',
    actions: ['tap'],
    approvedBy: 'auto-approve',
  },
  {
    auditId: 'audit_2',
    timestamp: 2_000,
    event: 'action',
    decision: 'denied',
    sessionId: 'session-1',
    platform: 'android',
    deviceId: 'emulator-5554',
    action: 'tap',
    reasonCode: 'CONSENT_REQUIRED',
  },
];

function makeState(
  autoApprove: NativeAppControlAutoApproveState = {
    enabled: true,
    expiresAt: Date.now() + 600_000,
    windowMinutes: 15,
  },
): NativeAppControlState {
  return {
    consents: [{ ...consent, args: { text: 'top-secret-value' } } as NativeAppControlConsent],
    grants: [grant],
    confirmations: [confirmation],
    audit,
    autoApprove,
  };
}

function installApi(state: NativeAppControlState) {
  const api = {
    state: vi.fn().mockResolvedValue(state),
    requestConsent: vi.fn(),
    grantConsent: vi.fn().mockResolvedValue(grant),
    denyConsent: vi.fn().mockResolvedValue(true),
    revokeGrant: vi.fn().mockResolvedValue({ revoked: true, removed: 1 }),
    checkConsent: vi.fn().mockResolvedValue({ allowed: true, grant }),
    approveConfirmation: vi.fn().mockResolvedValue({
      confirmationId: confirmation.confirmationId,
      sessionId: confirmation.sessionId,
      platform: confirmation.platform,
      deviceId: confirmation.deviceId,
      action: confirmation.action,
      summary: confirmation.summary,
      approvedAt: 1_000,
      expiresAt: 9_999_999_999_999,
      approvedBy: 'user',
    }),
    denyConfirmation: vi.fn().mockResolvedValue(true),
    setAutoApprove: vi.fn().mockResolvedValue({
      enabled: true,
      expiresAt: Date.now() + 900_000,
      windowMinutes: 15,
    }),
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { nativeAppControl: api };
  return api;
}

describe('NativeAppControlPanel', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('shows pending consents, confirmations, grants, audit records, and auto-approve state', async () => {
    installApi(makeState());
    render(<NativeAppControlPanel sessionId="session-1" />);

    expect(await screen.findByTestId('native-app-control-panel')).toBeTruthy();
    expect(screen.getByTestId('native-app-auto-approve-badge').textContent).toContain(
      'nativeAppControl.autoApproveBadgeOn',
    );
    expect(screen.getByText('nativeAppControl.autoApproveOn')).toBeTruthy();
    expect(screen.getAllByText('session-1').length).toBeGreaterThan(0);
    expect(screen.getAllByText('emulator-5554').length).toBeGreaterThan(0);
    expect(
      screen.getAllByText('nativeAppControl.actionNames.tap, nativeAppControl.actionNames.swipe')
        .length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('nativeAppControl.risk.adbAuthorizedDevice')).toBeTruthy();
    expect(screen.queryByText('adb_authorized_device_required')).toBeNull();
    expect(screen.getByText('nativeAppControl.singleUse')).toBeTruthy();
    expect(screen.getByText('nativeAppControl.actionNames.inputText')).toBeTruthy();
    expect(screen.getAllByText('nativeAppControl.approvedByAuto').length).toBeGreaterThan(0);
    expect(screen.getByText(/nativeAppControl.reasons.CONSENT_REQUIRED/)).toBeTruthy();
    expect(screen.queryByText('top-secret-value')).toBeNull();
    expect(screen.getAllByTestId('native-app-audit-entry')).toHaveLength(2);

    for (const name of [
      'nativeAppControl.grant',
      'nativeAppControl.deny',
      'nativeAppControl.check',
      'nativeAppControl.approve',
      'nativeAppControl.revoke',
    ]) {
      expect(screen.getAllByRole('button', { name }).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByRole('button', { name: 'nativeAppControl.deny' })).toHaveLength(2);
  });

  it('sends grant, approval, check, and revoke actions to the host bridge', async () => {
    const api = installApi(makeState());
    render(<NativeAppControlPanel sessionId="session-1" />);
    await screen.findByTestId('native-app-control-panel');

    fireEvent.click(screen.getByRole('button', { name: 'nativeAppControl.grant' }));
    await waitFor(() => expect(api.grantConsent).toHaveBeenCalledWith('consent_1'));

    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'nativeAppControl.approve' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: 'nativeAppControl.approve' }));
    await waitFor(() => expect(api.approveConfirmation).toHaveBeenCalledWith('confirmation_1'));

    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'nativeAppControl.revoke' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: 'nativeAppControl.revoke' }));
    await waitFor(() =>
      expect(api.revokeGrant).toHaveBeenCalledWith({
        sessionId: grant.sessionId,
        grantId: 'grant_1',
      }),
    );

    await waitFor(() =>
      expect(
        (screen.getAllByRole('button', { name: 'nativeAppControl.check' })[0] as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'nativeAppControl.check' })[0]);
    await waitFor(() =>
      expect(api.checkConsent).toHaveBeenCalledWith({
        sessionId: 'session-1',
        deviceId: 'emulator-5554',
        action: 'tap',
      }),
    );
    expect((await screen.findAllByText('nativeAppControl.checkAllowed')).length).toBeGreaterThan(0);
  });

  it('shows auto-approve off with a plain switch and lets the user opt in', async () => {
    const api = installApi(
      makeState({ enabled: false, expiresAt: null, windowMinutes: 15 }),
    );
    render(<NativeAppControlPanel sessionId="session-1" />);
    await screen.findByTestId('native-app-control-panel');

    expect(screen.getByTestId('native-app-auto-approve-badge').textContent).toContain(
      'nativeAppControl.autoApproveBadgeOff',
    );
    expect(screen.getByText('nativeAppControl.autoApproveOff')).toBeTruthy();
    const toggle = screen.getByRole('switch', {
      name: 'nativeAppControl.autoApproveLabel',
    });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('nativeAppControl.autoApproveLabel')).toBeTruthy();

    fireEvent.click(toggle);
    await waitFor(() => expect(api.setAutoApprove).toHaveBeenCalledWith('session-1', true));
  });

  it('polls the active session state and stops polling on unmount', async () => {
    vi.useFakeTimers();
    const api = installApi({
      consents: [],
      grants: [],
      confirmations: [],
      audit: [],
      autoApprove: { enabled: false, expiresAt: null, windowMinutes: 15 },
    });
    const view = render(<NativeAppControlPanel sessionId="session-1" />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(api.state).toHaveBeenCalledTimes(1);
    expect(api.state).toHaveBeenCalledWith('session-1');
    expect(screen.getByTestId('native-app-empty')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NATIVE_APP_CONTROL_POLL_INTERVAL_MS);
    });
    expect(api.state).toHaveBeenCalledTimes(2);

    view.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NATIVE_APP_CONTROL_POLL_INTERVAL_MS * 3);
    });
    expect(api.state).toHaveBeenCalledTimes(2);
  });

  it('shows a plain-language load error and retries', async () => {
    const api = installApi(makeState());
    api.state.mockRejectedValueOnce(new Error('bridge failure'));
    render(<NativeAppControlPanel sessionId="session-1" />);
    expect(await screen.findByText('nativeAppControl.loadFailed')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'nativeAppControl.retry' }));
    expect(await screen.findByTestId('native-app-control-panel')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'nativeAppControl.grant' })).toBeTruthy();
    expect(api.state.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
