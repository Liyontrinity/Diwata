export const NATIVE_APP_CONTROL_CHANNELS = {
  state: 'native-app-control:state',
  requestConsent: 'native-app-control:request-consent',
  grantConsent: 'native-app-control:grant-consent',
  denyConsent: 'native-app-control:deny-consent',
  revokeConsent: 'native-app-control:revoke-consent',
  checkConsent: 'native-app-control:check-consent',
  approveConfirmation: 'native-app-control:approve-confirmation',
  denyConfirmation: 'native-app-control:deny-confirmation',
  setAutoApprove: 'native-app-control:set-auto-approve',
} as const;

export type NativeAppControlPlatform = 'android';
export type NativeAppControlApprovalActor = 'user' | 'auto-approve';

export interface NativeAppControlAutoApproveState {
  enabled: boolean;
  expiresAt: number | null;
  windowMinutes: number;
}

export type NativeAppControlAction =
  | 'observe'
  | 'launch_app'
  | 'tap'
  | 'swipe'
  | 'input_text'
  | 'press_key'
  | 'scroll';

export type NativeAppControlErrorCode =
  | 'SESSION_REQUIRED'
  | 'ACTION_UNSUPPORTED'
  | 'CAPABILITY_UNSUPPORTED'
  | 'OS_PERMISSION_REQUIRED'
  | 'CONSENT_REQUIRED'
  | 'CONFIRMATION_REQUIRED'
  | 'EXECUTION_FAILED';

export interface NativeAppControlConsentInput {
  sessionId: string;
  deviceId: string;
  actions: NativeAppControlAction[];
  reason?: string;
}

export interface NativeAppControlConsent {
  consentId: string;
  sessionId: string;
  platform: NativeAppControlPlatform;
  deviceId: string;
  actions: NativeAppControlAction[];
  summary: string;
  risks: string[];
  createdAt: number;
  expiresAt: number;
}

export interface NativeAppControlGrant {
  grantId: string;
  sessionId: string;
  platform: NativeAppControlPlatform;
  deviceId: string;
  actions: NativeAppControlAction[];
  grantedAt: number;
  expiresAt: number;
  consentId: string;
  consentSummary: string;
  approvedBy: NativeAppControlApprovalActor;
}

export interface NativeAppControlConfirmation {
  confirmationId: string;
  sessionId: string;
  platform: NativeAppControlPlatform;
  deviceId: string;
  action: NativeAppControlAction;
  summary: string;
  createdAt: number;
  expiresAt: number;
}

export interface NativeAppControlConfirmationApproval {
  confirmationId: string;
  sessionId: string;
  platform: NativeAppControlPlatform;
  deviceId: string;
  action: NativeAppControlAction;
  summary: string;
  approvedAt: number;
  expiresAt: number;
  approvedBy: NativeAppControlApprovalActor;
}

export interface NativeAppControlAuditRecord {
  auditId: string;
  timestamp: number;
  event: 'action' | 'grant' | 'revoke' | 'confirmation';
  decision: 'allowed' | 'denied' | 'revoked' | 'failed';
  sessionId: string;
  platform: NativeAppControlPlatform | 'unknown';
  deviceId?: string;
  action?: NativeAppControlAction;
  actions?: NativeAppControlAction[];
  tier?: 'control' | 'sensitive' | 'unknown';
  reasonCode?: NativeAppControlErrorCode;
  grantId?: string;
  confirmationId?: string;
  approvedBy?: NativeAppControlApprovalActor;
  target?: string;
  durationMs?: number;
}

export interface NativeAppControlState {
  consents: NativeAppControlConsent[];
  grants: NativeAppControlGrant[];
  confirmations: NativeAppControlConfirmation[];
  audit: NativeAppControlAuditRecord[];
  autoApprove: NativeAppControlAutoApproveState;
}

export interface NativeAppControlRevokeInput {
  grantId?: string;
  sessionId?: string;
}

export interface NativeAppControlRevokeResult {
  revoked: boolean;
  removed: number;
}

export interface NativeAppControlCheckInput {
  sessionId: string;
  deviceId: string;
  action: NativeAppControlAction;
}

export interface NativeAppControlCheckResult {
  allowed: boolean;
  grant?: NativeAppControlGrant;
  reason?: 'CONSENT_REQUIRED' | 'UNSUPPORTED_ACTION';
}

export interface NativeAppControlApi {
  state(sessionId?: string): Promise<NativeAppControlState>;
  requestConsent(input: NativeAppControlConsentInput): Promise<NativeAppControlConsent>;
  grantConsent(consentId: string): Promise<NativeAppControlGrant>;
  denyConsent(consentId: string): Promise<boolean>;
  revokeGrant(input: NativeAppControlRevokeInput): Promise<NativeAppControlRevokeResult>;
  checkConsent(input: NativeAppControlCheckInput): Promise<NativeAppControlCheckResult>;
  approveConfirmation(confirmationId: string): Promise<NativeAppControlConfirmationApproval>;
  denyConfirmation(confirmationId: string): Promise<boolean>;
  setAutoApprove(sessionId: string, enabled: boolean): Promise<NativeAppControlAutoApproveState>;
}
