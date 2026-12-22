import { ipcMain } from 'electron';
import type { NativeAppControlPolicy } from '@cindy/mcps';
import { NATIVE_APP_CONTROL_CHANNELS } from '../../shared/nativeAppControl.js';
import { assertTrustedAppRendererEvent } from '../security/trustedAppRenderer.js';
import { nativeAppAutoApprove, nativeAppControl } from '../mcp-integrations/android.js';
import { createLogger } from '../logger.js';
import { throwIpcError } from '../utils/ipcValidate.js';
import type { NativeAppAutoApproveController } from './nativeAppAutoApprove.js';
import { createNativeAppControlIpcHandlers } from './nativeAppControlIpcCore.js';

const log = createLogger('native-app-control-ipc');

export function registerNativeAppControlIpc(
  policy: NativeAppControlPolicy = nativeAppControl,
  autoApprove: NativeAppAutoApproveController = nativeAppAutoApprove,
): void {
  const handlers = createNativeAppControlIpcHandlers(policy, autoApprove);
  const handle = <T>(channel: string, run: (...args: unknown[]) => T) => {
    if (typeof ipcMain.removeHandler === 'function') ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      assertTrustedAppRendererEvent(event);
      try {
        return run(...args);
      } catch (err) {
        if (err && typeof err === 'object' && 'code' in err) throw err;
        log.warn('Native app control IPC handler failed', { channel, code: 'INTERNAL' });
        throwIpcError('INTERNAL', 'Native app control request failed.');
      }
    });
  };

  handle(NATIVE_APP_CONTROL_CHANNELS.state, (sessionId) => handlers.state(sessionId));
  handle(NATIVE_APP_CONTROL_CHANNELS.requestConsent, (input) => handlers.requestConsent(input));
  handle(NATIVE_APP_CONTROL_CHANNELS.grantConsent, (consentId) => handlers.grantConsent(consentId));
  handle(NATIVE_APP_CONTROL_CHANNELS.denyConsent, (consentId) => handlers.denyConsent(consentId));
  handle(NATIVE_APP_CONTROL_CHANNELS.revokeConsent, (input) => handlers.revokeConsent(input));
  handle(NATIVE_APP_CONTROL_CHANNELS.checkConsent, (input) => handlers.checkConsent(input));
  handle(NATIVE_APP_CONTROL_CHANNELS.approveConfirmation, (confirmationId) =>
    handlers.approveConfirmation(confirmationId));
  handle(NATIVE_APP_CONTROL_CHANNELS.denyConfirmation, (confirmationId) =>
    handlers.denyConfirmation(confirmationId));
  handle(NATIVE_APP_CONTROL_CHANNELS.setAutoApprove, (sessionId, enabled) =>
    handlers.setAutoApprove(sessionId, enabled));
}
