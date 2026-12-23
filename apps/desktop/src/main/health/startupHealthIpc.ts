import { ipcMain } from 'electron';

import { STARTUP_HEALTH_LAST_REPORT_CHANNEL } from '../../shared/startupHealth.js';
import { readLastHealthReport } from './startupHealth.js';

let registered = false;

export interface RegisterStartupHealthIpcOptions {
  reportFilePath: string;
}

export function registerStartupHealthIpc(opts: RegisterStartupHealthIpcOptions): void {
  if (registered) return;
  registered = true;
  ipcMain.handle(STARTUP_HEALTH_LAST_REPORT_CHANNEL, async () => {
    try {
      const report = await readLastHealthReport(opts.reportFilePath);
      return report;
    } catch {
      return null;
    }
  });
}

export function _resetStartupHealthIpcForTests(): void {
  registered = false;
  try {
    ipcMain.removeHandler(STARTUP_HEALTH_LAST_REPORT_CHANNEL);
  } catch {
    // ignore
  }
}
