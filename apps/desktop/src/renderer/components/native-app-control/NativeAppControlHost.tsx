import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { companionChatTarget } from '@/features/bots/companionChatTarget';
import { resolveAgentIslandVisibleSessionIdFromPath } from '@/lib/agentIslandVisibleSessionRoute';
import { NativeAppControlPanel } from './NativeAppControlPanel';

export function NativeAppControlHost() {
  const { t } = useTranslation();
  const location = useLocation();
  const sessionId =
    resolveAgentIslandVisibleSessionIdFromPath(location.pathname) ??
    companionChatTarget(location.pathname, location.search) ??
    null;
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(false);
  }, [sessionId]);

  if (!sessionId || !window.electronAPI?.nativeAppControl) return null;

  return (
    <div className="fixed bottom-4 right-4 z-float" data-testid="native-app-control-host">
      {collapsed ? (
        <button
          type="button"
          className="rounded-full border border-[var(--border-default)] bg-[var(--surface-card)] px-3 py-1.5 text-12 font-medium text-[var(--text-primary)] shadow-lg"
          onClick={() => setCollapsed(false)}
        >
          {t('nativeAppControl.open')}
        </button>
      ) : (
        <NativeAppControlPanel sessionId={sessionId} onCollapse={() => setCollapsed(true)} />
      )}
    </div>
  );
}
