import { app } from 'electron';
import path from 'node:path';
import { desktopMakerLogger } from '../maker-host/logger-adapter.js';
import { createOverrideSettingsFile } from '../maker-host/override-settings-file.js';
import {
  isSettingBoolean,
  validateOptionalSettingsFields,
} from '../maker-host/settings-inspection.js';

export interface NativeAppAutoApproveSettings {
  autoApproveRequests: boolean;
  autoApproveUntil: number | null;
}

export const NATIVE_APP_CONTROL_DEFAULTS: NativeAppAutoApproveSettings = {
  autoApproveRequests: false,
  autoApproveUntil: null,
};

const log = desktopMakerLogger.child('native-app-control-settings');

function settingsFilePath(): string {
  return path.join(app.getPath('userData'), 'native-app-control-settings.json');
}

function normalizeAutoApproveUntil(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function normalize(raw: unknown): NativeAppAutoApproveSettings {
  if (!raw || typeof raw !== 'object') return { ...NATIVE_APP_CONTROL_DEFAULTS };
  const record = raw as Record<string, unknown>;
  const autoApproveRequests =
    typeof record.autoApproveRequests === 'boolean'
      ? record.autoApproveRequests
      : NATIVE_APP_CONTROL_DEFAULTS.autoApproveRequests;
  return {
    autoApproveRequests,
    autoApproveUntil: autoApproveRequests ? normalizeAutoApproveUntil(record.autoApproveUntil) : null,
  };
}

const store = createOverrideSettingsFile<NativeAppAutoApproveSettings>({
  validateOverrides: (raw) =>
    validateOptionalSettingsFields(raw, {
      autoApproveRequests: isSettingBoolean,
      autoApproveUntil: (value) => value === null || normalizeAutoApproveUntil(value) !== null,
    }),
  filePath: settingsFilePath,
  defaults: NATIVE_APP_CONTROL_DEFAULTS,
  normalize,
  log,
  label: 'native-app-control',
});

export function readNativeAppAutoApproveSettings(): NativeAppAutoApproveSettings {
  return store.read();
}

export function writeNativeAppAutoApproveSettings(
  patch: Partial<NativeAppAutoApproveSettings>,
): void {
  store.writePatch(patch);
  log.info('native app control auto-approve setting written', {
    autoApproveRequests: patch.autoApproveRequests === true,
  });
}

export const __testing = { normalize };
