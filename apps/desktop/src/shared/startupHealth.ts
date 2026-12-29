export const STARTUP_HEALTH_LAST_REPORT_CHANNEL = 'startup-health:last-report';

export interface StartupHealthReportSummary {
  overall: 'ok' | 'degraded' | 'failed';
  id?: string;
  startedAt?: string;
  finishedAt?: string;
  checks?: { name: string; status: 'ok' | 'degraded' | 'failed'; detail: string; durationMs: number }[];
}
