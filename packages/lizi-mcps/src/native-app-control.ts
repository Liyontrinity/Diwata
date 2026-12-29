import { createHash, randomUUID } from 'node:crypto';

export type NativeAppPlatform =
  | 'android'
  | 'ios'
  | 'macos'
  | 'windows'
  | 'linux'
  | 'harmonyos'
  | 'unknown';

export type NativeAppAction =
  | 'observe'
  | 'launch_app'
  | 'tap'
  | 'swipe'
  | 'input_text'
  | 'press_key'
  | 'scroll';

export type NativeAppAuthorizationTier = 'control' | 'sensitive';
export type NativeAppApprovalActor = 'user' | 'auto-approve';
export type NativeAppSupport = 'supported' | 'conditional' | 'unsupported';

export interface NativeAppCapability {
  readonly platform: NativeAppPlatform;
  readonly action: NativeAppAction;
  readonly support: NativeAppSupport;
  readonly tier: (args?: Record<string, unknown>) => NativeAppAuthorizationTier;
  readonly requiredOsPermissions: readonly string[];
  readonly unsupportedReason?: string;
  readonly constraints: readonly string[];
}

export const NATIVE_APP_ACTIONS: readonly NativeAppAction[] = [
  'observe',
  'launch_app',
  'tap',
  'swipe',
  'input_text',
  'press_key',
  'scroll',
];

export const NATIVE_APP_PLATFORMS: readonly NativeAppPlatform[] = [
  'android',
  'ios',
  'macos',
  'windows',
  'linux',
  'harmonyos',
  'unknown',
];

const ACTION_LABELS: Record<NativeAppAction, string> = {
  observe: 'observe the current app and screen',
  launch_app: 'launch an app',
  tap: 'tap the screen',
  swipe: 'swipe the screen',
  input_text: 'type text into the focused field',
  press_key: 'press a device key',
  scroll: 'scroll the screen',
};

const PLATFORM_LABELS: Record<NativeAppPlatform, string> = {
  android: 'Android',
  ios: 'iOS',
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
  harmonyos: 'HarmonyOS',
  unknown: 'this device',
};

const controlTier = (): NativeAppAuthorizationTier => 'control';
const sensitiveTier = (): NativeAppAuthorizationTier => 'sensitive';
const pressKeyTier = (args?: Record<string, unknown>): NativeAppAuthorizationTier =>
  typeof args?.key === 'string' && args.key.trim().toUpperCase() === 'POWER' ? 'sensitive' : 'control';

const IOS_UNSUPPORTED_REASON = 'ios_app_sandbox_blocks_cross_app_control';
const HARMONY_UNSUPPORTED_REASON = 'no_supported_cross_app_control_api_integrated';
const UNKNOWN_UNSUPPORTED_REASON = 'platform_capabilities_unknown';

function capability(
  platform: NativeAppPlatform,
  action: NativeAppAction,
  value: Omit<NativeAppCapability, 'platform' | 'action'>,
): NativeAppCapability {
  return { platform, action, ...value };
}

const CAPABILITY_LIST: readonly NativeAppCapability[] = [
  capability('android', 'observe', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['adb_authorized_device_required', 'locked_screen_and_secure_fields_stay_enforced_by_android'],
  }),
  capability('android', 'launch_app', {
    support: 'supported',
    tier: sensitiveTier,
    requiredOsPermissions: [],
    constraints: ['adb_authorized_device_required', 'launcher_activity_only_no_arbitrary_intents'],
  }),
  capability('android', 'tap', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['adb_authorized_device_required', 'locked_screen_stays_enforced_by_android'],
  }),
  capability('android', 'swipe', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['adb_authorized_device_required', 'locked_screen_stays_enforced_by_android'],
  }),
  capability('android', 'input_text', {
    support: 'supported',
    tier: sensitiveTier,
    requiredOsPermissions: [],
    constraints: ['adb_authorized_device_required', 'secure_fields_stay_protected_by_android'],
  }),
  capability('android', 'press_key', {
    support: 'supported',
    tier: pressKeyTier,
    requiredOsPermissions: [],
    constraints: ['adb_authorized_device_required', 'power_key_requires_confirmation'],
  }),
  capability('android', 'scroll', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['adb_authorized_device_required'],
  }),

  capability('macos', 'observe', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: ['screen-recording'],
    constraints: ['host_computer_use_driver_only', 'per_app_control_consent_stays_enforced_by_macos'],
  }),
  capability('macos', 'launch_app', {
    support: 'supported',
    tier: sensitiveTier,
    requiredOsPermissions: ['accessibility'],
    constraints: ['host_computer_use_driver_only', 'per_app_control_consent_stays_enforced_by_macos'],
  }),
  capability('macos', 'tap', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: ['accessibility'],
    constraints: ['host_computer_use_driver_only', 'secure_fields_stay_protected_by_os'],
  }),
  capability('macos', 'swipe', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: ['accessibility'],
    constraints: ['host_computer_use_driver_only'],
  }),
  capability('macos', 'input_text', {
    support: 'supported',
    tier: sensitiveTier,
    requiredOsPermissions: ['accessibility'],
    constraints: ['host_computer_use_driver_only', 'secure_fields_stay_protected_by_os'],
  }),
  capability('macos', 'press_key', {
    support: 'supported',
    tier: pressKeyTier,
    requiredOsPermissions: ['accessibility'],
    constraints: ['host_computer_use_driver_only', 'session_level_shortcuts_stay_blocked'],
  }),
  capability('macos', 'scroll', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: ['accessibility'],
    constraints: ['host_computer_use_driver_only'],
  }),

  capability('windows', 'observe', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'uac_and_secure_desktop_stay_enforced_by_windows'],
  }),
  capability('windows', 'launch_app', {
    support: 'supported',
    tier: sensitiveTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'uac_prompts_are_not_automated'],
  }),
  capability('windows', 'tap', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'uac_and_secure_desktop_stay_enforced_by_windows'],
  }),
  capability('windows', 'swipe', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only'],
  }),
  capability('windows', 'input_text', {
    support: 'supported',
    tier: sensitiveTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'secure_fields_stay_protected_by_os'],
  }),
  capability('windows', 'press_key', {
    support: 'supported',
    tier: pressKeyTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'session_level_shortcuts_stay_blocked'],
  }),
  capability('windows', 'scroll', {
    support: 'supported',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only'],
  }),

  capability('linux', 'observe', {
    support: 'conditional',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'session_must_allow_screen_capture'],
  }),
  capability('linux', 'launch_app', {
    support: 'conditional',
    tier: sensitiveTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'session_must_allow_app_launch'],
  }),
  capability('linux', 'tap', {
    support: 'conditional',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'wayland_or_x11_session_may_refuse_input'],
  }),
  capability('linux', 'swipe', {
    support: 'conditional',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'wayland_or_x11_session_may_refuse_input'],
  }),
  capability('linux', 'input_text', {
    support: 'conditional',
    tier: sensitiveTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'wayland_or_x11_session_may_refuse_input'],
  }),
  capability('linux', 'press_key', {
    support: 'conditional',
    tier: pressKeyTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'session_level_shortcuts_stay_blocked'],
  }),
  capability('linux', 'scroll', {
    support: 'conditional',
    tier: controlTier,
    requiredOsPermissions: [],
    constraints: ['host_computer_use_driver_only', 'wayland_or_x11_session_may_refuse_input'],
  }),

  ...(['ios', 'harmonyos', 'unknown'] as const).flatMap((platform) =>
    NATIVE_APP_ACTIONS.map((action) =>
      capability(platform, action, {
        support: 'unsupported',
        tier: controlTier,
        requiredOsPermissions: [],
        unsupportedReason:
          platform === 'ios'
            ? IOS_UNSUPPORTED_REASON
            : platform === 'harmonyos'
              ? HARMONY_UNSUPPORTED_REASON
              : UNKNOWN_UNSUPPORTED_REASON,
        constraints: [],
      }),
    ),
  ),
];

const CAPABILITY_INDEX = new Map<string, NativeAppCapability>(
  CAPABILITY_LIST.map((entry) => [`${entry.platform}:${entry.action}`, entry]),
);

export function getNativeAppCapability(
  platform: NativeAppPlatform,
  action: NativeAppAction,
): NativeAppCapability | undefined {
  return CAPABILITY_INDEX.get(`${platform}:${action}`);
}

export function listNativeAppCapabilities(platform: NativeAppPlatform): NativeAppCapability[] {
  return NATIVE_APP_ACTIONS
    .map((action) => getNativeAppCapability(platform, action))
    .filter((entry): entry is NativeAppCapability => entry !== undefined);
}

export function nativeAppActionLabel(action: NativeAppAction): string {
  return ACTION_LABELS[action];
}

export function nativeAppPlatformLabel(platform: NativeAppPlatform): string {
  return PLATFORM_LABELS[platform];
}

export type NativeAppControlErrorCode =
  | 'SESSION_REQUIRED'
  | 'ACTION_UNSUPPORTED'
  | 'CAPABILITY_UNSUPPORTED'
  | 'OS_PERMISSION_REQUIRED'
  | 'CONSENT_REQUIRED'
  | 'CONFIRMATION_REQUIRED'
  | 'EXECUTION_FAILED';

export type NativeAppOsPermissionState = 'granted' | 'missing' | 'unknown' | 'not-applicable';

export interface NativeAppConsentInput {
  sessionId: string;
  platform: NativeAppPlatform;
  deviceId: string;
  actions: readonly NativeAppAction[];
  reason?: string;
}

export interface NativeAppConsentRequest {
  consentId: string;
  sessionId: string;
  platform: NativeAppPlatform;
  deviceId: string;
  actions: NativeAppAction[];
  summary: string;
  risks: string[];
  createdAt: number;
  expiresAt: number;
}

export interface NativeAppGrant {
  grantId: string;
  sessionId: string;
  platform: NativeAppPlatform;
  deviceId: string;
  actions: NativeAppAction[];
  grantedAt: number;
  expiresAt: number;
  consentId: string;
  consentSummary: string;
  approvedBy: NativeAppApprovalActor;
}

export interface NativeAppConfirmationInput {
  sessionId: string;
  platform: NativeAppPlatform;
  deviceId: string;
  action: NativeAppAction;
  args?: Record<string, unknown>;
}

export interface NativeAppConfirmationRequest {
  confirmationId: string;
  sessionId: string;
  platform: NativeAppPlatform;
  deviceId: string;
  action: NativeAppAction;
  digest: string;
  summary: string;
  createdAt: number;
  expiresAt: number;
}

export interface NativeAppConfirmationApproval {
  confirmationId: string;
  sessionId: string;
  platform: NativeAppPlatform;
  deviceId: string;
  action: NativeAppAction;
  digest: string;
  summary: string;
  approvedAt: number;
  expiresAt: number;
  approvedBy: NativeAppApprovalActor;
}

export type NativeAppAuditEvent = 'action' | 'grant' | 'revoke' | 'confirmation';
export type NativeAppAuditDecision = 'allowed' | 'denied' | 'revoked' | 'failed';

export interface NativeAppAuditRecord {
  auditId: string;
  timestamp: number;
  event: NativeAppAuditEvent;
  decision: NativeAppAuditDecision;
  sessionId: string;
  platform: NativeAppPlatform;
  deviceId?: string;
  action?: NativeAppAction;
  actions?: NativeAppAction[];
  tier?: NativeAppAuthorizationTier | 'unknown';
  reasonCode?: NativeAppControlErrorCode;
  grantId?: string;
  confirmationId?: string;
  approvedBy?: NativeAppApprovalActor;
  target?: string;
  durationMs?: number;
}

export interface NativeAppAutoApproveInput {
  approvedBy?: NativeAppApprovalActor;
  isOwnerSession: (sessionId: string) => boolean;
}

export interface NativeAppAutoApproveResult {
  granted: number;
  approved: number;
}

export interface NativeAppExecutionInput {
  sessionId: string;
  platform: NativeAppPlatform;
  deviceId: string;
  action: NativeAppAction;
  args?: Record<string, unknown>;
  osPermission?: NativeAppOsPermissionState;
  requestUserConfirmation?: (request: NativeAppConfirmationRequest) => boolean | Promise<boolean>;
}

export type NativeAppExecutionResult<T> =
  | {
      ok: true;
      result: T;
      auditId: string;
      grantId: string;
      confirmationId?: string;
    }
  | {
      ok: false;
      errorCode: NativeAppControlErrorCode;
      message: string;
      auditId: string;
      consent?: NativeAppConsentRequest;
      confirmation?: NativeAppConfirmationRequest;
    };

export interface NativeAppControlPolicyOptions {
  now?: () => number;
  idFactory?: (prefix: string) => string;
  maxGrants?: number;
  maxAuditEntries?: number;
  maxPendingConsents?: number;
  maxPendingConfirmations?: number;
  grantTtlMs?: number;
  consentTtlMs?: number;
  confirmationTtlMs?: number;
  maxGrantTtlMs?: number;
  auditSink?: (record: NativeAppAuditRecord) => void;
}

const DEFAULT_MAX_GRANTS = 32;
const DEFAULT_MAX_AUDIT_ENTRIES = 256;
const DEFAULT_MAX_PENDING_CONSENTS = 16;
const DEFAULT_MAX_PENDING_CONFIRMATIONS = 32;
const DEFAULT_GRANT_TTL_MS = 30 * 60 * 1_000;
const DEFAULT_CONSENT_TTL_MS = 5 * 60 * 1_000;
const DEFAULT_CONFIRMATION_TTL_MS = 2 * 60 * 1_000;
const DEFAULT_MAX_GRANT_TTL_MS = 12 * 60 * 60 * 1_000;

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)
    .join(',')}}`;
}

function actionDigest(
  sessionId: string,
  platform: NativeAppPlatform,
  deviceId: string,
  action: NativeAppAction,
  args: Record<string, unknown>,
): string {
  const payload = stableSerialize({ sessionId, platform, deviceId, action, args });
  return createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

function truncateText(value: string, max = 120): string {
  return value.length <= max ? value : `${value.slice(0, max)}...`;
}

function safeTarget(action: NativeAppAction, args: Record<string, unknown>): string | undefined {
  if (action === 'launch_app') {
    const packageName = [args.package, args.bundle_id, args.name].find(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    );
    const activity = typeof args.activity === 'string' && args.activity.trim()
      ? `/${args.activity.trim()}`
      : '';
    return packageName ? truncateText(`${packageName.trim()}${activity}`) : undefined;
  }
  if (action === 'press_key') {
    return typeof args.key === 'string' && args.key.trim()
      ? truncateText(args.key.trim().toUpperCase(), 32)
      : undefined;
  }
  if (action === 'tap') {
    if (typeof args.element_index === 'number') return `element:${args.element_index}`;
    return 'coordinates';
  }
  if (action === 'swipe') return 'gesture';
  if (action === 'input_text') return 'redacted-text';
  if (action === 'observe') return 'device-state';
  if (action === 'scroll') return 'scroll';
  return undefined;
}

function cloneConsent(value: NativeAppConsentRequest): NativeAppConsentRequest {
  return { ...value, actions: [...value.actions], risks: [...value.risks] };
}

function cloneGrant(value: NativeAppGrant): NativeAppGrant {
  return { ...value, actions: [...value.actions] };
}

function cloneConfirmationRequest(value: NativeAppConfirmationRequest): NativeAppConfirmationRequest {
  return { ...value };
}

function cloneConfirmationApproval(value: NativeAppConfirmationApproval): NativeAppConfirmationApproval {
  return { ...value };
}

function cloneAudit(record: NativeAppAuditRecord): NativeAppAuditRecord {
  return { ...record, ...(record.actions ? { actions: [...record.actions] } : {}) };
}

function normalizedSessionId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizedDeviceId(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function normalizeActions(actions: readonly NativeAppAction[]): NativeAppAction[] {
  const result: NativeAppAction[] = [];
  for (const action of actions) {
    if (!NATIVE_APP_ACTIONS.includes(action)) {
      throw new Error(`[nativeAppControl] unknown action: ${String(action)}`);
    }
    if (!result.includes(action)) result.push(action);
  }
  if (result.length === 0) {
    throw new Error('[nativeAppControl] at least one action is required');
  }
  return result;
}

function assertSupportedActions(platform: NativeAppPlatform, actions: readonly NativeAppAction[]): void {
  for (const action of actions) {
    const entry = getNativeAppCapability(platform, action);
    if (!entry || entry.support === 'unsupported') {
      const reason = entry?.unsupportedReason ?? 'action_unknown';
      throw new Error(`[nativeAppControl] action ${platform}/${action} is unsupported: ${reason}`);
    }
  }
}

export class NativeAppControlPolicy {
  private readonly now: () => number;
  private readonly idFactory: (prefix: string) => string;
  private readonly maxGrants: number;
  private readonly maxAuditEntries: number;
  private readonly maxPendingConsents: number;
  private readonly maxPendingConfirmations: number;
  private readonly grantTtlMs: number;
  private readonly consentTtlMs: number;
  private readonly confirmationTtlMs: number;
  private readonly maxGrantTtlMs: number;
  private readonly auditSink?: (record: NativeAppAuditRecord) => void;
  private readonly grants = new Map<string, NativeAppGrant>();
  private readonly pendingConsents = new Map<string, NativeAppConsentRequest>();
  private readonly pendingConfirmations = new Map<string, NativeAppConfirmationRequest>();
  private readonly approvals = new Map<string, NativeAppConfirmationApproval>();
  private readonly audits: NativeAppAuditRecord[] = [];
  private readonly revokedAutoApproveScopes = new Set<string>();

  constructor(options: NativeAppControlPolicyOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.idFactory = options.idFactory ?? ((prefix) => `${prefix}_${randomUUID()}`);
    this.maxGrants = Math.max(1, options.maxGrants ?? DEFAULT_MAX_GRANTS);
    this.maxAuditEntries = Math.max(1, options.maxAuditEntries ?? DEFAULT_MAX_AUDIT_ENTRIES);
    this.maxPendingConsents = Math.max(1, options.maxPendingConsents ?? DEFAULT_MAX_PENDING_CONSENTS);
    this.maxPendingConfirmations = Math.max(
      1,
      options.maxPendingConfirmations ?? DEFAULT_MAX_PENDING_CONFIRMATIONS,
    );
    this.maxGrantTtlMs = Math.max(1, options.maxGrantTtlMs ?? DEFAULT_MAX_GRANT_TTL_MS);
    this.grantTtlMs = Math.min(
      this.maxGrantTtlMs,
      Math.max(1, options.grantTtlMs ?? DEFAULT_GRANT_TTL_MS),
    );
    this.consentTtlMs = Math.max(1, options.consentTtlMs ?? DEFAULT_CONSENT_TTL_MS);
    this.confirmationTtlMs = Math.max(1, options.confirmationTtlMs ?? DEFAULT_CONFIRMATION_TTL_MS);
    if (options.auditSink) this.auditSink = options.auditSink;
  }

  listCapabilities(platform: NativeAppPlatform): NativeAppCapability[] {
    return listNativeAppCapabilities(platform);
  }

  listGrants(sessionId?: string): NativeAppGrant[] {
    this.pruneExpired();
    const values = [...this.grants.values()];
    return values
      .filter((grant) => sessionId === undefined || grant.sessionId === sessionId)
      .map(cloneGrant);
  }

  listPendingConsents(sessionId?: string): NativeAppConsentRequest[] {
    this.pruneExpired();
    return [...this.pendingConsents.values()]
      .filter((consent) => sessionId === undefined || consent.sessionId === sessionId)
      .map(cloneConsent);
  }

  listPendingConfirmations(sessionId?: string): NativeAppConfirmationRequest[] {
    this.pruneExpired();
    return [...this.pendingConfirmations.values()]
      .filter((request) => sessionId === undefined || request.sessionId === sessionId)
      .map(cloneConfirmationRequest);
  }

  checkConsent(input: {
    sessionId: string;
    platform: NativeAppPlatform;
    deviceId: string;
    action: NativeAppAction;
  }): NativeAppGrant | undefined {
    const sessionId = normalizedSessionId(input.sessionId);
    const deviceId = normalizedDeviceId(input.deviceId);
    if (!sessionId || !deviceId) return undefined;
    this.pruneExpired();
    const grant = this.findGrant(sessionId, input.platform, deviceId, input.action);
    return grant ? cloneGrant(grant) : undefined;
  }

  listAudit(filter: { sessionId?: string; limit?: number } = {}): NativeAppAuditRecord[] {
    const values = this.audits
      .filter((record) => filter.sessionId === undefined || record.sessionId === filter.sessionId)
      .map(cloneAudit);
    if (filter.limit !== undefined && filter.limit >= 0) {
      return values.slice(Math.max(0, values.length - filter.limit));
    }
    return values;
  }

  getConsent(consentId: string): NativeAppConsentRequest | undefined {
    this.pruneExpired();
    const consent = this.pendingConsents.get(consentId);
    return consent ? cloneConsent(consent) : undefined;
  }

  getConfirmation(confirmationId: string): NativeAppConfirmationRequest | undefined {
    this.pruneExpired();
    const request = this.pendingConfirmations.get(confirmationId);
    return request ? cloneConfirmationRequest(request) : undefined;
  }

  requestConsent(input: NativeAppConsentInput): NativeAppConsentRequest {
    const sessionId = normalizedSessionId(input.sessionId);
    if (!sessionId) throw new Error('[nativeAppControl] sessionId is required');
    const deviceId = normalizedDeviceId(input.deviceId);
    if (!deviceId) throw new Error('[nativeAppControl] deviceId is required');
    const actions = normalizeActions(input.actions);
    assertSupportedActions(input.platform, actions);
    this.pruneExpired();
    while (this.pendingConsents.size >= this.maxPendingConsents) {
      const oldest = this.pendingConsents.keys().next().value;
      if (oldest === undefined) break;
      this.pendingConsents.delete(oldest);
    }
    const createdAt = this.now();
    const expiresAt = createdAt + this.consentTtlMs;
    const platformLabel = nativeAppPlatformLabel(input.platform);
    const actionList = actions.map(nativeAppActionLabel).join(', ');
    const reason = input.reason?.trim() ? ` Reason: ${truncateText(input.reason.trim(), 160)}.` : '';
    const summary = `Allow Cindy to ${actionList} on ${platformLabel} device "${truncateText(deviceId, 80)}" for session "${truncateText(sessionId, 80)}" only.${reason} The grant expires automatically and you can revoke it at any time.`;
    const risks = new Set<string>([
      'Sensitive actions need a separate confirmation for each exact request.',
      'OS security, app sandboxing, lock screens, secure fields, and permissions stay enforced.',
    ]);
    for (const action of actions) {
      const entry = getNativeAppCapability(input.platform, action);
      for (const constraint of entry?.constraints ?? []) risks.add(constraint);
    }
    const consent: NativeAppConsentRequest = {
      consentId: this.idFactory('consent'),
      sessionId,
      platform: input.platform,
      deviceId,
      actions,
      summary,
      risks: [...risks],
      createdAt,
      expiresAt,
    };
    this.pendingConsents.set(consent.consentId, consent);
    return cloneConsent(consent);
  }

  grantConsent(
    consentId: string,
    options: { approvedBy?: NativeAppApprovalActor } = {},
  ): NativeAppGrant {
    this.pruneExpired();
    const consent = this.pendingConsents.get(consentId);
    if (!consent) {
      throw new Error('[nativeAppControl] consent request is missing, expired, or already granted');
    }
    if (this.grants.size >= this.maxGrants) {
      throw new Error('[nativeAppControl] grant limit reached; revoke an existing grant first');
    }
    const approvedBy = options.approvedBy ?? 'user';
    this.pendingConsents.delete(consentId);
    if (approvedBy === 'user') {
      this.revokedAutoApproveScopes.delete(
        this.autoApproveScopeKey(consent.sessionId, consent.platform, consent.deviceId, consent.actions),
      );
    }
    const grantedAt = this.now();
    const expiresAt = Math.min(consent.expiresAt, grantedAt + this.grantTtlMs);
    const grant: NativeAppGrant = {
      grantId: this.idFactory('grant'),
      sessionId: consent.sessionId,
      platform: consent.platform,
      deviceId: consent.deviceId,
      actions: [...consent.actions],
      grantedAt,
      expiresAt,
      consentId: consent.consentId,
      consentSummary: consent.summary,
      approvedBy,
    };
    this.grants.set(grant.grantId, grant);
    this.recordAudit({
      event: 'grant',
      decision: 'allowed',
      sessionId: grant.sessionId,
      platform: grant.platform,
      deviceId: grant.deviceId,
      actions: [...grant.actions],
      grantId: grant.grantId,
      approvedBy,
    });
    return cloneGrant(grant);
  }

  denyConsent(consentId: string, sessionId?: string): boolean {
    this.pruneExpired();
    const consent = this.pendingConsents.get(consentId);
    if (!consent) return false;
    if (sessionId !== undefined && consent.sessionId !== sessionId) return false;
    this.pendingConsents.delete(consentId);
    this.recordAudit({
      event: 'revoke',
      decision: 'denied',
      sessionId: consent.sessionId,
      platform: consent.platform,
      deviceId: consent.deviceId,
      actions: [...consent.actions],
    });
    return true;
  }

  revokeGrant(grantId: string, sessionId?: string): boolean {
    this.pruneExpired();
    const grant = this.grants.get(grantId);
    if (!grant) return false;
    if (sessionId !== undefined && grant.sessionId !== sessionId) return false;
    this.revokedAutoApproveScopes.add(
      this.autoApproveScopeKey(grant.sessionId, grant.platform, grant.deviceId, grant.actions),
    );
    this.grants.delete(grantId);
    this.clearSessionApprovals(grant.sessionId);
    this.recordAudit({
      event: 'revoke',
      decision: 'revoked',
      sessionId: grant.sessionId,
      platform: grant.platform,
      deviceId: grant.deviceId,
      actions: [...grant.actions],
      grantId: grant.grantId,
    });
    return true;
  }

  revokeSession(sessionId: string): number {
    const normalized = normalizedSessionId(sessionId);
    if (!normalized) return 0;
    this.pruneExpired();
    const removedGrants: NativeAppGrant[] = [];
    for (const [id, grant] of this.grants) {
      if (grant.sessionId !== normalized) continue;
      this.revokedAutoApproveScopes.add(
        this.autoApproveScopeKey(grant.sessionId, grant.platform, grant.deviceId, grant.actions),
      );
      this.grants.delete(id);
      removedGrants.push(grant);
    }
    let removedPending = 0;
    for (const [id, consent] of this.pendingConsents) {
      if (consent.sessionId !== normalized) continue;
      this.pendingConsents.delete(id);
      removedPending += 1;
    }
    for (const [id, request] of this.pendingConfirmations) {
      if (request.sessionId !== normalized) continue;
      this.pendingConfirmations.delete(id);
      removedPending += 1;
    }
    removedPending += this.clearSessionApprovals(normalized);
    if (removedGrants.length > 0 || removedPending > 0) {
      const first = removedGrants[0];
      const actions = [...new Set(removedGrants.flatMap((grant) => grant.actions))];
      this.recordAudit({
        event: 'revoke',
        decision: 'revoked',
        sessionId: normalized,
        platform: first?.platform ?? 'unknown',
        ...(first ? { deviceId: first.deviceId } : {}),
        ...(actions.length > 0 ? { actions } : {}),
      });
    }
    return removedGrants.length + removedPending;
  }

  revokeAll(): number {
    this.pruneExpired();
    const sessions = new Set<string>();
    for (const grant of this.grants.values()) sessions.add(grant.sessionId);
    for (const consent of this.pendingConsents.values()) sessions.add(consent.sessionId);
    for (const request of this.pendingConfirmations.values()) sessions.add(request.sessionId);
    for (const approval of this.approvals.values()) sessions.add(approval.sessionId);
    let removed = 0;
    for (const sessionId of sessions) removed += this.revokeSession(sessionId);
    return removed;
  }

  requestConfirmation(input: NativeAppConfirmationInput): NativeAppConfirmationRequest {
    const sessionId = normalizedSessionId(input.sessionId);
    if (!sessionId) throw new Error('[nativeAppControl] sessionId is required');
    const deviceId = normalizedDeviceId(input.deviceId);
    if (!deviceId) throw new Error('[nativeAppControl] deviceId is required');
    const entry = getNativeAppCapability(input.platform, input.action);
    if (!entry || entry.support === 'unsupported') {
      throw new Error(`[nativeAppControl] action ${input.platform}/${input.action} is unsupported`);
    }
    const args = input.args ?? {};
    if (entry.tier(args) !== 'sensitive') {
      throw new Error(`[nativeAppControl] action ${input.platform}/${input.action} is not sensitive`);
    }
    this.pruneExpired();
    while (this.pendingConfirmations.size >= this.maxPendingConfirmations) {
      const oldest = this.pendingConfirmations.keys().next().value;
      if (oldest === undefined) break;
      this.pendingConfirmations.delete(oldest);
    }
    const createdAt = this.now();
    const expiresAt = createdAt + this.confirmationTtlMs;
    const platformLabel = nativeAppPlatformLabel(input.platform);
    const request: NativeAppConfirmationRequest = {
      confirmationId: this.idFactory('confirm'),
      sessionId,
      platform: input.platform,
      deviceId,
      action: input.action,
      digest: actionDigest(sessionId, input.platform, deviceId, input.action, args),
      summary: `Confirm sensitive action "${nativeAppActionLabel(input.action)}" on ${platformLabel} device "${truncateText(deviceId, 80)}" for this exact request. The approval can be used once and expires automatically.`,
      createdAt,
      expiresAt,
    };
    this.pendingConfirmations.set(request.confirmationId, request);
    return cloneConfirmationRequest(request);
  }

  approveConfirmation(
    confirmationId: string,
    options: { approvedBy?: NativeAppApprovalActor } = {},
  ): NativeAppConfirmationApproval {
    this.pruneExpired();
    const request = this.pendingConfirmations.get(confirmationId);
    if (!request) {
      throw new Error('[nativeAppControl] confirmation request is missing, expired, or already resolved');
    }
    const approvedBy = options.approvedBy ?? 'user';
    this.pendingConfirmations.delete(confirmationId);
    while (this.approvals.size >= this.maxPendingConfirmations) {
      const oldest = this.approvals.keys().next().value;
      if (oldest === undefined) break;
      this.approvals.delete(oldest);
    }
    const approvedAt = this.now();
    const approval: NativeAppConfirmationApproval = {
      confirmationId: request.confirmationId,
      sessionId: request.sessionId,
      platform: request.platform,
      deviceId: request.deviceId,
      action: request.action,
      digest: request.digest,
      summary: request.summary,
      approvedAt,
      expiresAt: approvedAt + this.confirmationTtlMs,
      approvedBy,
    };
    this.approvals.set(approval.confirmationId, approval);
    this.recordAudit({
      event: 'confirmation',
      decision: 'allowed',
      sessionId: approval.sessionId,
      platform: approval.platform,
      deviceId: approval.deviceId,
      action: approval.action,
      confirmationId: approval.confirmationId,
      approvedBy,
    });
    return cloneConfirmationApproval(approval);
  }

  autoApprovePending(input: NativeAppAutoApproveInput): NativeAppAutoApproveResult {
    const approvedBy = input.approvedBy ?? 'auto-approve';
    this.pruneExpired();
    let granted = 0;
    let approved = 0;
    for (const consent of [...this.pendingConsents.values()]) {
      if (!input.isOwnerSession(consent.sessionId)) continue;
      if (this.revokedAutoApproveScopes.has(
        this.autoApproveScopeKey(consent.sessionId, consent.platform, consent.deviceId, consent.actions),
      )) continue;
      try {
        this.grantConsent(consent.consentId, { approvedBy });
        granted += 1;
      } catch {
        continue;
      }
    }
    for (const request of [...this.pendingConfirmations.values()]) {
      if (!input.isOwnerSession(request.sessionId)) continue;
      try {
        this.approveConfirmation(request.confirmationId, { approvedBy });
        approved += 1;
      } catch {
        continue;
      }
    }
    return { granted, approved };
  }

  denyConfirmation(confirmationId: string): boolean {
    this.pruneExpired();
    const request = this.pendingConfirmations.get(confirmationId);
    if (!request) return false;
    this.pendingConfirmations.delete(confirmationId);
    this.recordAudit({
      event: 'confirmation',
      decision: 'denied',
      sessionId: request.sessionId,
      platform: request.platform,
      deviceId: request.deviceId,
      action: request.action,
      confirmationId: request.confirmationId,
    });
    return true;
  }

  async execute<T>(
    input: NativeAppExecutionInput,
    run: () => Promise<T> | T,
  ): Promise<NativeAppExecutionResult<T>> {
    const sessionId = normalizedSessionId(input.sessionId);
    if (!sessionId) {
      const auditId = this.recordAudit({
        event: 'action',
        decision: 'denied',
        sessionId: '',
        platform: input.platform,
        deviceId: normalizedDeviceId(input.deviceId),
        action: input.action,
        tier: 'unknown',
        reasonCode: 'SESSION_REQUIRED',
      });
      return {
        ok: false,
        errorCode: 'SESSION_REQUIRED',
        message: 'A session is required before Cindy can control an application.',
        auditId,
      };
    }
    const deviceId = normalizedDeviceId(input.deviceId);
    const args = input.args ?? {};
    const target = safeTarget(input.action, args);
    const entry = getNativeAppCapability(input.platform, input.action);
    if (!entry) {
      const auditId = this.recordAudit({
        event: 'action',
        decision: 'denied',
        sessionId,
        platform: input.platform,
        deviceId,
        action: input.action,
        tier: 'unknown',
        reasonCode: 'ACTION_UNSUPPORTED',
        ...(target ? { target } : {}),
      });
      return {
        ok: false,
        errorCode: 'ACTION_UNSUPPORTED',
        message: `The action "${String(input.action)}" is not supported by the capability registry.`,
        auditId,
      };
    }
    if (entry.support === 'unsupported') {
      const reason = entry.unsupportedReason ?? 'platform_unsupported';
      const auditId = this.recordAudit({
        event: 'action',
        decision: 'denied',
        sessionId,
        platform: input.platform,
        deviceId,
        action: input.action,
        tier: 'unknown',
        reasonCode: 'CAPABILITY_UNSUPPORTED',
        ...(target ? { target } : {}),
      });
      return {
        ok: false,
        errorCode: 'CAPABILITY_UNSUPPORTED',
        message: `Cindy cannot ${nativeAppActionLabel(input.action)} on ${nativeAppPlatformLabel(input.platform)}: ${reason}. No OS security control was bypassed.`,
        auditId,
      };
    }
    if (entry.requiredOsPermissions.length > 0 && input.osPermission !== 'granted') {
      const auditId = this.recordAudit({
        event: 'action',
        decision: 'denied',
        sessionId,
        platform: input.platform,
        deviceId,
        action: input.action,
        tier: entry.tier(args),
        reasonCode: 'OS_PERMISSION_REQUIRED',
        ...(target ? { target } : {}),
      });
      return {
        ok: false,
        errorCode: 'OS_PERMISSION_REQUIRED',
        message: `The operating system has not granted ${entry.requiredOsPermissions.join(', ')} for ${nativeAppPlatformLabel(input.platform)}. Ask the user to grant it in OS settings; Cindy does not bypass OS permissions.`,
        auditId,
      };
    }
    const tier = entry.tier(args);
    this.pruneExpired();
    if (!deviceId) {
      const auditId = this.recordAudit({
        event: 'action',
        decision: 'denied',
        sessionId,
        platform: input.platform,
        deviceId: '',
        action: input.action,
        tier,
        reasonCode: 'CONSENT_REQUIRED',
        ...(target ? { target } : {}),
      });
      return {
        ok: false,
        errorCode: 'CONSENT_REQUIRED',
        message: 'A target device is required before Cindy can request consent for this action.',
        auditId,
      };
    }
    const grant = this.findGrant(sessionId, input.platform, deviceId, input.action);
    if (!grant) {
      const consent = this.ensureConsent({
        sessionId,
        platform: input.platform,
        deviceId,
        actions: [input.action],
        ...(target ? { reason: `Requested action: ${input.action} (${target}).` } : {}),
      });
      const auditId = this.recordAudit({
        event: 'action',
        decision: 'denied',
        sessionId,
        platform: input.platform,
        deviceId,
        action: input.action,
        tier,
        reasonCode: 'CONSENT_REQUIRED',
        ...(target ? { target } : {}),
      });
      return {
        ok: false,
        errorCode: 'CONSENT_REQUIRED',
        message: `Explicit user consent is required before this action: ${consent.summary}`,
        auditId,
        consent,
      };
    }
    let confirmationId: string | undefined;
    if (tier === 'sensitive') {
      const digest = actionDigest(sessionId, input.platform, deviceId, input.action, args);
      const approved = this.consumeApproval(sessionId, input.platform, deviceId, input.action, digest);
      if (approved) {
        confirmationId = approved.confirmationId;
      } else {
        const request = this.ensureConfirmation({
          sessionId,
          platform: input.platform,
          deviceId,
          action: input.action,
          args,
        });
        let userApproved = false;
        if (input.requestUserConfirmation) {
          try {
            userApproved = (await input.requestUserConfirmation(cloneConfirmationRequest(request))) === true;
          } catch {
            userApproved = false;
          }
        }
        if (userApproved) {
          this.pruneExpired();
          if (!this.grants.has(grant.grantId)) {
            const consent = this.ensureConsent({
              sessionId,
              platform: input.platform,
              deviceId,
              actions: [input.action],
              ...(target ? { reason: `Requested action: ${input.action} (${target}).` } : {}),
            });
            const auditId = this.recordAudit({
              event: 'action',
              decision: 'denied',
              sessionId,
              platform: input.platform,
              deviceId,
              action: input.action,
              tier,
              reasonCode: 'CONSENT_REQUIRED',
              ...(target ? { target } : {}),
            });
            return {
              ok: false,
              errorCode: 'CONSENT_REQUIRED',
              message: `Explicit user consent is required before this action: ${consent.summary}`,
              auditId,
              consent,
            };
          }
          this.pendingConfirmations.delete(request.confirmationId);
          confirmationId = request.confirmationId;
          this.recordAudit({
            event: 'confirmation',
            decision: 'allowed',
            sessionId,
            platform: input.platform,
            deviceId,
            action: input.action,
            confirmationId,
          });
        } else {
          const auditId = this.recordAudit({
            event: 'action',
            decision: 'denied',
            sessionId,
            platform: input.platform,
            deviceId,
            action: input.action,
            tier,
            reasonCode: 'CONFIRMATION_REQUIRED',
            grantId: grant.grantId,
            ...(target ? { target } : {}),
          });
          return {
            ok: false,
            errorCode: 'CONFIRMATION_REQUIRED',
            message: `This sensitive action needs an explicit user confirmation for this exact request: ${request.summary}`,
            auditId,
            confirmation: request,
          };
        }
      }
    }
    const startedAt = this.now();
    try {
      const result = await run();
      const auditId = this.recordAudit({
        event: 'action',
        decision: 'allowed',
        sessionId,
        platform: input.platform,
        deviceId,
        action: input.action,
        tier,
        grantId: grant.grantId,
        ...(confirmationId ? { confirmationId } : {}),
        ...(target ? { target } : {}),
        durationMs: Math.max(0, this.now() - startedAt),
      });
      return {
        ok: true,
        result,
        auditId,
        grantId: grant.grantId,
        ...(confirmationId ? { confirmationId } : {}),
      };
    } catch {
      const auditId = this.recordAudit({
        event: 'action',
        decision: 'failed',
        sessionId,
        platform: input.platform,
        deviceId,
        action: input.action,
        tier,
        reasonCode: 'EXECUTION_FAILED',
        grantId: grant.grantId,
        ...(confirmationId ? { confirmationId } : {}),
        ...(target ? { target } : {}),
        durationMs: Math.max(0, this.now() - startedAt),
      });
      return {
        ok: false,
        errorCode: 'EXECUTION_FAILED',
        message: 'The authorized action failed. Check the device state and OS permissions, then ask the user before retrying.',
        auditId,
      };
    }
  }

  private findGrant(
    sessionId: string,
    platform: NativeAppPlatform,
    deviceId: string,
    action: NativeAppAction,
  ): NativeAppGrant | undefined {
    for (const grant of this.grants.values()) {
      if (
        grant.sessionId === sessionId &&
        grant.platform === platform &&
        grant.deviceId === deviceId &&
        grant.actions.includes(action)
      ) {
        return grant;
      }
    }
    return undefined;
  }

  private ensureConsent(input: NativeAppConsentInput): NativeAppConsentRequest {
    for (const consent of this.pendingConsents.values()) {
      if (
        consent.sessionId === input.sessionId &&
        consent.platform === input.platform &&
        consent.deviceId === input.deviceId &&
        input.actions.every((action) => consent.actions.includes(action))
      ) {
        return cloneConsent(consent);
      }
    }
    return this.requestConsent(input);
  }

  private ensureConfirmation(input: NativeAppConfirmationInput): NativeAppConfirmationRequest {
    const args = input.args ?? {};
    const digest = actionDigest(
      normalizedSessionId(input.sessionId),
      input.platform,
      normalizedDeviceId(input.deviceId),
      input.action,
      args,
    );
    for (const request of this.pendingConfirmations.values()) {
      if (
        request.sessionId === normalizedSessionId(input.sessionId) &&
        request.digest === digest
      ) {
        return cloneConfirmationRequest(request);
      }
    }
    return this.requestConfirmation(input);
  }

  private consumeApproval(
    sessionId: string,
    platform: NativeAppPlatform,
    deviceId: string,
    action: NativeAppAction,
    digest: string,
  ): NativeAppConfirmationApproval | undefined {
    for (const [id, approval] of this.approvals) {
      if (
        approval.sessionId === sessionId &&
        approval.platform === platform &&
        approval.deviceId === deviceId &&
        approval.action === action &&
        approval.digest === digest
      ) {
        this.approvals.delete(id);
        return approval;
      }
    }
    return undefined;
  }

  private clearSessionApprovals(sessionId: string): number {
    let removed = 0;
    for (const [id, approval] of this.approvals) {
      if (approval.sessionId !== sessionId) continue;
      this.approvals.delete(id);
      removed += 1;
    }
    for (const [id, request] of this.pendingConfirmations) {
      if (request.sessionId !== sessionId) continue;
      this.pendingConfirmations.delete(id);
      removed += 1;
    }
    return removed;
  }

  private autoApproveScopeKey(
    sessionId: string,
    platform: NativeAppPlatform,
    deviceId: string,
    actions: readonly NativeAppAction[],
  ): string {
    return `${sessionId}\u0000${platform}\u0000${deviceId}\u0000${[...actions].sort().join(',')}`;
  }

  private pruneExpired(): void {
    const now = this.now();
    for (const [id, grant] of this.grants) {
      if (grant.expiresAt <= now) {
        this.revokedAutoApproveScopes.add(
          this.autoApproveScopeKey(grant.sessionId, grant.platform, grant.deviceId, grant.actions),
        );
        this.grants.delete(id);
      }
    }
    for (const [id, consent] of this.pendingConsents) {
      if (consent.expiresAt <= now) this.pendingConsents.delete(id);
    }
    for (const [id, request] of this.pendingConfirmations) {
      if (request.expiresAt <= now) this.pendingConfirmations.delete(id);
    }
    for (const [id, approval] of this.approvals) {
      if (approval.expiresAt <= now) this.approvals.delete(id);
    }
  }

  private recordAudit(record: Omit<NativeAppAuditRecord, 'auditId' | 'timestamp'>): string {
    const auditId = this.idFactory('audit');
    const entry: NativeAppAuditRecord = {
      ...record,
      auditId,
      timestamp: this.now(),
    };
    this.audits.push(entry);
    while (this.audits.length > this.maxAuditEntries) this.audits.shift();
    if (this.auditSink) {
      try {
        this.auditSink(cloneAudit(entry));
      } catch {
        return auditId;
      }
    }
    return auditId;
  }
}

export function createNativeAppControlPolicy(
  options: NativeAppControlPolicyOptions = {},
): NativeAppControlPolicy {
  return new NativeAppControlPolicy(options);
}
