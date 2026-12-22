import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { extractIpcError } from '@/utils/ipcError';
import type {
  NativeAppControlAction,
  NativeAppControlAuditRecord,
  NativeAppControlAutoApproveState,
  NativeAppControlConfirmation,
  NativeAppControlConsent,
  NativeAppControlGrant,
  NativeAppControlState,
} from '../../../shared/nativeAppControl';

export const NATIVE_APP_CONTROL_POLL_INTERVAL_MS = 2_000;

const RISK_KEYS: Record<string, string> = {
  'Sensitive actions need a separate confirmation for each exact request.': 'separateConfirmation',
  'OS security, app sandboxing, lock screens, secure fields, and permissions stay enforced.': 'osSecurity',
  adb_authorized_device_required: 'adbAuthorizedDevice',
  locked_screen_and_secure_fields_stay_enforced_by_android: 'lockedScreenAndSecureFields',
  locked_screen_stays_enforced_by_android: 'lockedScreen',
  launcher_activity_only_no_arbitrary_intents: 'launcherOnly',
  secure_fields_stay_protected_by_android: 'secureFields',
  power_key_requires_confirmation: 'powerKey',
};

const ACTION_KEYS: Record<NativeAppControlAction, string> = {
  observe: 'observe',
  launch_app: 'launchApp',
  tap: 'tap',
  swipe: 'swipe',
  input_text: 'inputText',
  press_key: 'pressKey',
  scroll: 'scroll',
};

interface Notice {
  kind: 'error' | 'info';
  key: string;
}

function actionErrorKey(err: unknown): string {
  const code = extractIpcError(err)?.code;
  if (code === 'NOT_FOUND') return 'nativeAppControl.requestHandled';
  if (code === 'PERMISSION_DENIED') return 'nativeAppControl.permissionDenied';
  return 'nativeAppControl.actionFailed';
}

function formatTime(ms: number, locale: string | undefined): string {
  try {
    return new Date(ms).toLocaleTimeString(locale || undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ms).toLocaleTimeString();
  }
}

function remainingMinutes(expiresAt: number | null): number {
  if (typeof expiresAt !== 'number') return 0;
  return Math.max(1, Math.ceil((expiresAt - Date.now()) / 60_000));
}

export function NativeAppControlPanel({
  sessionId,
  onCollapse,
}: {
  sessionId: string;
  onCollapse?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<NativeAppControlState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [checkResults, setCheckResults] = useState<Record<string, 'allowed' | 'denied'>>({});
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const api = window.electronAPI?.nativeAppControl;

  const refresh = useCallback(async () => {
    if (!api) return;
    const seq = ++requestSeqRef.current;
    try {
      const next = await api.state(sessionId);
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setState(next);
      setLoadFailed(false);
    } catch {
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setLoadFailed(true);
    }
  }, [api, sessionId]);

  useEffect(() => {
    mountedRef.current = true;
    if (!api) return;
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, NATIVE_APP_CONTROL_POLL_INTERVAL_MS);
    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
      requestSeqRef.current += 1;
    };
  }, [api, refresh]);

  const runAction = useCallback(
    async (key: string, action: () => Promise<unknown>, fallbackKey = 'nativeAppControl.actionFailed') => {
      if (busyKey !== null) return;
      setBusyKey(key);
      setNotice(null);
      try {
        await action();
        if (!mountedRef.current) return;
        await refresh();
      } catch (err) {
        if (!mountedRef.current) return;
        setNotice({
          kind: 'error',
          key: fallbackKey === 'nativeAppControl.actionFailed' ? actionErrorKey(err) : fallbackKey,
        });
        await refresh();
      } finally {
        if (mountedRef.current) setBusyKey(null);
      }
    },
    [busyKey, refresh],
  );

  const actionLabel = (action: NativeAppControlAction) =>
    t(`nativeAppControl.actionNames.${ACTION_KEYS[action] ?? 'observe'}`);

  const actionListLabel = (actions: NativeAppControlAction[]) =>
    actions.map(actionLabel).join(', ');

  const riskLabel = (risk: string) =>
    t(`nativeAppControl.risk.${RISK_KEYS[risk] ?? 'general'}`);

  const toggleAutoApprove = (enabled: boolean) => {
    if (!api) return;
    void runAction(
      'auto-approve',
      async () => {
        await api.setAutoApprove(sessionId, enabled);
      },
      'nativeAppControl.autoApproveSaveFailed',
    );
  };

  const checkAccess = (
    key: string,
    input: { sessionId: string; deviceId: string; action: NativeAppControlAction },
  ) => {
    if (!api) return;
    void runAction(key, async () => {
      const result = await api.checkConsent(input);
      if (!mountedRef.current) return;
      setCheckResults((prev) => ({ ...prev, [key]: result.allowed ? 'allowed' : 'denied' }));
      setNotice({
        kind: 'info',
        key: result.allowed ? 'nativeAppControl.checkAllowed' : 'nativeAppControl.checkDenied',
      });
    });
  };

  const auditActor = (record: {
    approvedBy?: NativeAppControlAuditRecord['approvedBy'];
  }): string | null => {
    if (!record.approvedBy) return null;
    return t(
      record.approvedBy === 'auto-approve'
        ? 'nativeAppControl.approvedByAuto'
        : 'nativeAppControl.approvedByUser',
    );
  };

  if (!api) return null;

  const autoApprove: NativeAppControlAutoApproveState = state?.autoApprove ?? {
    enabled: false,
    expiresAt: null,
    windowMinutes: 15,
  };
  const busy = busyKey !== null;
  const consents: NativeAppControlConsent[] = state?.consents ?? [];
  const confirmations: NativeAppControlConfirmation[] = state?.confirmations ?? [];
  const grants: NativeAppControlGrant[] = state?.grants ?? [];
  const audit: NativeAppControlAuditRecord[] = state?.audit ?? [];
  const pendingCount = consents.length + confirmations.length;

  const renderConsent = (consent: NativeAppControlConsent) => (
    <article
      key={consent.consentId}
      className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] p-3"
      data-testid="native-app-consent"
    >
      <p className="text-13 font-medium text-[var(--text-primary)]">
        {t('nativeAppControl.consentTitle')}
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-12 text-[var(--text-secondary)]">
        <dt className="font-medium">{t('nativeAppControl.session')}</dt>
        <dd className="break-all">{consent.sessionId}</dd>
        <dt className="font-medium">{t('nativeAppControl.device')}</dt>
        <dd className="break-all">{consent.deviceId}</dd>
        <dt className="font-medium">{t('nativeAppControl.actions')}</dt>
        <dd>{actionListLabel(consent.actions)}</dd>
      </dl>
      <p className="mt-2 text-12 font-medium text-[var(--text-primary)]">
        {t('nativeAppControl.risks')}
      </p>
      <ul className="mt-1 list-disc pl-5 text-12 text-[var(--text-secondary)]">
        {consent.risks.map((risk) => (
          <li key={risk}>{riskLabel(risk)}</li>
        ))}
      </ul>
      <p className="mt-2 text-11 text-[var(--text-tertiary)]">
        {t('nativeAppControl.expires', {
          time: formatTime(consent.expiresAt, i18n?.language),
        })}
      </p>
      {checkResults[`consent:${consent.consentId}`] && (
        <p className="mt-1 text-12 text-[var(--text-secondary)]">
          {t(
            checkResults[`consent:${consent.consentId}`] === 'allowed'
              ? 'nativeAppControl.checkAllowed'
              : 'nativeAppControl.checkDenied',
          )}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="cta"
          disabled={busy}
          onClick={() => {
            void runAction(`grant:${consent.consentId}`, () =>
              api.grantConsent(consent.consentId),
            );
          }}
        >
          {t('nativeAppControl.grant')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            checkAccess(`consent:${consent.consentId}`, {
              sessionId: consent.sessionId,
              deviceId: consent.deviceId,
              action: consent.actions[0] ?? 'tap',
            });
          }}
        >
          {t('nativeAppControl.check')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          tone="danger"
          disabled={busy}
          onClick={() => {
            void runAction(`deny:${consent.consentId}`, () =>
              api.denyConsent(consent.consentId),
            );
          }}
        >
          {t('nativeAppControl.deny')}
        </Button>
      </div>
    </article>
  );

  const renderConfirmation = (confirmation: NativeAppControlConfirmation) => (
    <article
      key={confirmation.confirmationId}
      className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] p-3"
      data-testid="native-app-confirmation"
    >
      <p className="text-13 font-medium text-[var(--text-primary)]">
        {t('nativeAppControl.confirmationTitle')}
      </p>
      <p className="mt-1 break-words text-12 text-[var(--text-secondary)]">{confirmation.summary}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-12 text-[var(--text-secondary)]">
        <dt className="font-medium">{t('nativeAppControl.session')}</dt>
        <dd className="break-all">{confirmation.sessionId}</dd>
        <dt className="font-medium">{t('nativeAppControl.device')}</dt>
        <dd className="break-all">{confirmation.deviceId}</dd>
        <dt className="font-medium">{t('nativeAppControl.action')}</dt>
        <dd>{actionLabel(confirmation.action)}</dd>
      </dl>
      <p className="mt-2 text-12 text-[var(--text-primary)]">{t('nativeAppControl.singleUse')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="cta"
          disabled={busy}
          onClick={() => {
            void runAction(`approve:${confirmation.confirmationId}`, () =>
              api.approveConfirmation(confirmation.confirmationId),
            );
          }}
        >
          {t('nativeAppControl.approve')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          tone="danger"
          disabled={busy}
          onClick={() => {
            void runAction(`deny-confirmation:${confirmation.confirmationId}`, () =>
              api.denyConfirmation(confirmation.confirmationId),
            );
          }}
        >
          {t('nativeAppControl.deny')}
        </Button>
      </div>
    </article>
  );

  const renderGrant = (grant: NativeAppControlGrant) => (
    <article
      key={grant.grantId}
      className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] p-3"
      data-testid="native-app-grant"
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-12 text-[var(--text-secondary)]">
        <dt className="font-medium">{t('nativeAppControl.session')}</dt>
        <dd className="break-all">{grant.sessionId}</dd>
        <dt className="font-medium">{t('nativeAppControl.device')}</dt>
        <dd className="break-all">{grant.deviceId}</dd>
        <dt className="font-medium">{t('nativeAppControl.actions')}</dt>
        <dd>{actionListLabel(grant.actions)}</dd>
        <dt className="font-medium">{t('nativeAppControl.approvedBy')}</dt>
        <dd>{auditActor(grant)}</dd>
        <dt className="font-medium">{t('nativeAppControl.expiresLabel')}</dt>
        <dd>{formatTime(grant.expiresAt, i18n?.language)}</dd>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            checkAccess(`grant:${grant.grantId}`, {
              sessionId: grant.sessionId,
              deviceId: grant.deviceId,
              action: grant.actions[0] ?? 'tap',
            });
          }}
        >
          {t('nativeAppControl.check')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          tone="danger"
          disabled={busy}
          onClick={() => {
            void runAction(`revoke:${grant.grantId}`, () =>
              api.revokeGrant({ sessionId: grant.sessionId, grantId: grant.grantId }),
            );
          }}
        >
          {t('nativeAppControl.revoke')}
        </Button>
      </div>
    </article>
  );

  const renderAudit = (record: NativeAppControlAuditRecord, index: number) => {
    const actor = auditActor(record);
    return (
      <li
        key={`${record.timestamp}-${record.event}-${record.grantId ?? record.confirmationId ?? index}`}
        className="rounded-md border border-[var(--border-default)] p-2 text-11 text-[var(--text-secondary)]"
        data-testid="native-app-audit-entry"
      >
        <p className="text-12 text-[var(--text-primary)]">
          {t(`nativeAppControl.events.${record.event}`)} ·{' '}
          {t(`nativeAppControl.decisions.${record.decision}`)} ·{' '}
          {formatTime(record.timestamp, i18n?.language)}
        </p>
        <p className="mt-1 break-all">
          {t('nativeAppControl.session')}: {record.sessionId}
          {record.deviceId ? ` · ${t('nativeAppControl.device')}: ${record.deviceId}` : ''}
        </p>
        {record.actions && record.actions.length > 0 && (
          <p className="mt-1">
            {t('nativeAppControl.actions')}: {actionListLabel(record.actions)}
          </p>
        )}
        {record.action && (
          <p className="mt-1">
            {t('nativeAppControl.action')}: {actionLabel(record.action)}
          </p>
        )}
        {actor && (
          <p className="mt-1">
            {t('nativeAppControl.approvedBy')}: {actor}
          </p>
        )}
        {record.reasonCode && (
          <p className="mt-1">
            {t('nativeAppControl.reason')}:{' '}
            {t(`nativeAppControl.reasons.${record.reasonCode}`, {
              defaultValue: t('nativeAppControl.reasons.generic'),
            })}
          </p>
        )}
      </li>
    );
  };

  return (
    <section
      aria-label={t('nativeAppControl.title')}
      className="flex max-h-[70vh] w-[380px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] shadow-lg"
      data-testid="native-app-control-panel"
    >
      <header className="flex items-start justify-between gap-2 border-b border-[var(--border-default)] p-3">
        <div className="min-w-0">
          <h2 className="text-14 font-semibold text-[var(--text-primary)]">
            {t('nativeAppControl.title')}
          </h2>
          <p className="mt-1 text-11 text-[var(--text-secondary)]">
            {autoApprove.enabled
              ? t('nativeAppControl.autoApproveOn', {
                  minutes: remainingMinutes(autoApprove.expiresAt),
                })
              : t('nativeAppControl.autoApproveOff')}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <span
            className={
              autoApprove.enabled
                ? 'rounded-full bg-[var(--surface-chip)] px-2 py-0.5 text-11 font-medium text-[var(--text-primary)]'
                : 'rounded-full border border-[var(--border-default)] px-2 py-0.5 text-11 text-[var(--text-secondary)]'
            }
            data-testid="native-app-auto-approve-badge"
          >
            {autoApprove.enabled
              ? t('nativeAppControl.autoApproveBadgeOn')
              : t('nativeAppControl.autoApproveBadgeOff')}
          </span>
          {onCollapse && (
            <Button size="xxs" variant="secondary" onClick={onCollapse}>
              {t('nativeAppControl.collapse')}
            </Button>
          )}
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        <div className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-default)] p-3">
          <label
            htmlFor="native-app-control-auto-approve"
            className="flex min-w-0 flex-col gap-1"
          >
            <span className="text-13 font-medium text-[var(--text-primary)]">
              {t('nativeAppControl.autoApproveLabel')}
            </span>
            <span className="text-11 text-[var(--text-secondary)]">
              {t('nativeAppControl.autoApproveHint', { minutes: autoApprove.windowMinutes })}
            </span>
          </label>
          <Switch
            id="native-app-control-auto-approve"
            checked={autoApprove.enabled}
            onCheckedChange={toggleAutoApprove}
            aria-label={t('nativeAppControl.autoApproveLabel')}
            disabled={busy || state === null}
          />
        </div>

        {notice && (
          <p
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={
              notice.kind === 'error'
                ? 'rounded-md bg-[color-mix(in_srgb,hsl(var(--destructive))_12%,transparent)] p-2 text-12 text-[hsl(var(--destructive))]'
                : 'rounded-md bg-[var(--surface-elevated)] p-2 text-12 text-[var(--text-primary)]'
            }
          >
            {t(notice.key)}
          </p>
        )}

        {state === null && !loadFailed && (
          <p className="text-12 text-[var(--text-secondary)]" role="status">
            {t('nativeAppControl.loading')}
          </p>
        )}

        {loadFailed && (
          <div className="space-y-2" role="alert">
            <p className="text-12 text-[hsl(var(--destructive))]">{t('nativeAppControl.loadFailed')}</p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void refresh();
              }}
            >
              {t('nativeAppControl.retry')}
            </Button>
          </div>
        )}

        {state !== null && (
          <>
            {pendingCount === 0 && (
              <p className="text-12 text-[var(--text-secondary)]" data-testid="native-app-empty">
                {t('nativeAppControl.empty')}
              </p>
            )}

            {consents.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-12 font-semibold text-[var(--text-primary)]">
                  {t('nativeAppControl.consentsTitle')}
                </h3>
                {consents.map(renderConsent)}
              </div>
            )}

            {confirmations.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-12 font-semibold text-[var(--text-primary)]">
                  {t('nativeAppControl.confirmationsTitle')}
                </h3>
                {confirmations.map(renderConfirmation)}
              </div>
            )}

            {grants.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-12 font-semibold text-[var(--text-primary)]">
                  {t('nativeAppControl.grantsTitle')}
                </h3>
                {grants.map(renderGrant)}
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-12 font-semibold text-[var(--text-primary)]">
                {t('nativeAppControl.auditTitle')}
              </h3>
              {audit.length === 0 ? (
                <p className="text-12 text-[var(--text-secondary)]">
                  {t('nativeAppControl.noAudit')}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {[...audit].reverse().map(renderAudit)}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
