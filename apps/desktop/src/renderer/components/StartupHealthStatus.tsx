import { useEffect, useState } from 'react';

type Overall = 'ok' | 'degraded' | 'failed' | 'unknown';

export function StartupHealthStatus() {
  const [status, setStatus] = useState<Overall>('unknown');
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const api = (window as any)?.electronAPI?.startupHealth;
        if (!api?.getLastReport) return;
        const report = await api.getLastReport();
        if (cancelled) return;
        const overall = (report && typeof report === 'object' && 'overall' in report)
          ? (report as { overall: Overall }).overall
          : 'unknown';
        setStatus(overall);
      } catch {
        if (!cancelled) setStatus('unknown');
      }
    };
    void run();
    return () => { cancelled = true; };
  }, []);
  return (
    <span data-testid="startup-health-status" style={{ fontSize: 12, opacity: 0.8 }}>
      Health: {status}
    </span>
  );
}
