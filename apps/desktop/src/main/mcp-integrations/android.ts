import { assertAndroidDispatch } from '../maker-ipc/androidSettingsActionsCore.js';
import { app } from 'electron';
import { readAndroidAutomationSettings } from '../android-automation-settings-store.js';
import {
  readNativeAppAutoApproveSettings,
  writeNativeAppAutoApproveSettings,
} from '../native-app-control/nativeAppControlSettings.js';
import { outboundFetch } from '../maker-host/outbound-fetch.desktop.js';
import { createAndroidRuntime } from './androidRuntimeCore.js';
import { applyLowRamTuning, type AndroidBuildConfig } from './androidRuntime.js';

export type { AndroidMcpDepsOptions } from './androidRuntimeCore.js';

export const {
  clearAndroidStateSnapshotsForTest,
  setServerPreExistedForTest,
  disposeAndroidAdb,
  setAndroidPlatformToolsDownloadTimeoutForTest,
  setAndroidAutomationSettingsReaderForTest,
  resolveAdbCommandDetails,
  prepareAndroidAdb,
  callAndroidDriverTool,
  getAndroidStatusSummary,
  getAndroidMcpDeps,
  nativeAppControl,
  nativeAppAutoApprove,
} = createAndroidRuntime({
  getPath: name => app.getPath(name),
  getAppPath: () => app.getAppPath(),
  resourcesPath: () => process.resourcesPath,
  readSettings: () => readAndroidAutomationSettings(),
  readAutoApproveSettings: () => readNativeAppAutoApproveSettings(),
  writeAutoApproveSettings: patch => writeNativeAppAutoApproveSettings(patch),
  outboundFetch: (...args) => outboundFetch(...args),
  assertDispatch: () => assertAndroidDispatch(),
  probe: null,
});

export const androidRuntimeLowRamTuning = applyLowRamTuning<AndroidBuildConfig>(
  { appName: 'cindy', version: '0.1.0', abis: ['armeabi-v7a', 'arm64-v8a'] },
  { heapLimitBytes: 256 * 1024 * 1024, imageCacheBytes: 32 * 1024 * 1024, backgroundWorkLimit: 2 },
);
