export const FINANCIAL_CAPABILITIES = [
  'observe',
  'analyze',
  'recommend',
  'prepare',
  'execute',
] as const;

export type FinancialCapability = (typeof FINANCIAL_CAPABILITIES)[number];

export const FINANCIAL_OPERATIONS = [
  'account.read',
  'balance.read',
  'transaction.read',
  'position.read',
  'quote.read',
  'policy.read',
  'portfolio.analyze',
  'action.recommend',
  'order.prepare',
  'transfer.prepare',
  'payment.prepare',
  'policy.change.prepare',
  'order.submit',
  'order.cancel',
  'transfer.submit',
  'payment.submit',
  'policy.change.submit',
] as const;

export type FinancialOperation = (typeof FINANCIAL_OPERATIONS)[number];

export interface FinancialMoney {
  amount: string;
  currency: string;
}

export interface FinancialRecordSource {
  providerId: string;
  recordId: string;
  observedAtMs: number;
  fetchedAtMs: number;
  state: 'confirmed' | 'pending' | 'stale' | 'unknown';
}

export interface FinancialPermissionGrant {
  id: string;
  userId: string;
  providerId: string;
  accountId: string;
  capability: FinancialCapability;
  operations: readonly FinancialOperation[];
  issuedAtMs: number;
  expiresAtMs: number;
  revokedAtMs?: number | null;
  maxActionAmount?: FinancialMoney;
  allowedInstrumentIds?: readonly string[];
  allowedStrategyIds?: readonly string[];
}

export interface FinancialPermissionRequest {
  userId: string;
  providerId: string;
  accountId: string;
  capability: FinancialCapability;
  operation: FinancialOperation;
  amount?: FinancialMoney;
  instrumentId?: string;
  strategyId?: string;
}

export type FinancialPermissionDenialReason =
  | 'missing-grant'
  | 'invalid-request'
  | 'invalid-time'
  | 'invalid-grant'
  | 'revoked'
  | 'not-yet-active'
  | 'expired'
  | 'identity-mismatch'
  | 'capability-mismatch'
  | 'operation-not-granted'
  | 'invalid-amount'
  | 'amount-limit-missing'
  | 'amount-limit-exceeded'
  | 'instrument-not-granted'
  | 'strategy-not-granted';

export type FinancialPermissionDecision =
  | { allowed: true; grantId: string }
  | { allowed: false; reason: FinancialPermissionDenialReason };

const OPERATION_CAPABILITY: Record<FinancialOperation, FinancialCapability> = {
  'account.read': 'observe',
  'balance.read': 'observe',
  'transaction.read': 'observe',
  'position.read': 'observe',
  'quote.read': 'observe',
  'policy.read': 'observe',
  'portfolio.analyze': 'analyze',
  'action.recommend': 'recommend',
  'order.prepare': 'prepare',
  'transfer.prepare': 'prepare',
  'payment.prepare': 'prepare',
  'policy.change.prepare': 'prepare',
  'order.submit': 'execute',
  'order.cancel': 'execute',
  'transfer.submit': 'execute',
  'payment.submit': 'execute',
  'policy.change.submit': 'execute',
};

const AMOUNT_REQUIRED_OPERATIONS = new Set<FinancialOperation>([
  'order.submit',
  'transfer.submit',
  'payment.submit',
]);

const DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;

export function normalizeFinancialDecimal(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  const matched = DECIMAL_PATTERN.exec(value.trim());
  if (!matched) return null;

  const [, sign, rawWhole, rawFraction = ''] = matched;
  if (rawWhole.length > 40 || rawFraction.length > 18) return null;

  const whole = rawWhole.replace(/^0+(?=\d)/, '');
  const fraction = rawFraction.replace(/0+$/, '');
  const zero = whole === '0' && fraction.length === 0;
  return (sign === '-' && !zero ? '-' : '')
    + whole
    + (fraction ? '.' + fraction : '');
}

function decimalParts(value: string): { coefficient: bigint; scale: number } | null {
  const normalized = normalizeFinancialDecimal(value);
  if (normalized === null) return null;
  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [whole, fraction = ''] = unsigned.split('.');
  const coefficient = BigInt(whole + fraction);
  return { coefficient: negative ? -coefficient : coefficient, scale: fraction.length };
}

export function compareFinancialDecimals(left: unknown, right: unknown): -1 | 0 | 1 | null {
  if (typeof left !== 'string' || typeof right !== 'string') return null;
  const a = decimalParts(left);
  const b = decimalParts(right);
  if (!a || !b) return null;
  const scale = Math.max(a.scale, b.scale);
  const leftValue = a.coefficient * (10n ** BigInt(scale - a.scale));
  const rightValue = b.coefficient * (10n ** BigInt(scale - b.scale));
  return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
}

export function normalizeFinancialMoney(value: unknown): FinancialMoney | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Partial<FinancialMoney>;
  const amount = normalizeFinancialDecimal(raw.amount);
  if (amount === null || typeof raw.currency !== 'string' || !/^[A-Z]{3}$/.test(raw.currency)) return null;
  return { amount, currency: raw.currency };
}

export function compareFinancialMoney(left: unknown, right: unknown): -1 | 0 | 1 | null {
  const a = normalizeFinancialMoney(left);
  const b = normalizeFinancialMoney(right);
  if (!a || !b || a.currency !== b.currency) return null;
  return compareFinancialDecimals(a.amount, b.amount);
}

function isFinancialCapability(value: unknown): value is FinancialCapability {
  return typeof value === 'string' && (FINANCIAL_CAPABILITIES as readonly string[]).includes(value);
}

function isFinancialOperation(value: unknown): value is FinancialOperation {
  return typeof value === 'string' && (FINANCIAL_OPERATIONS as readonly string[]).includes(value);
}

function isOptionalStringList(value: unknown): boolean {
  return value === undefined || (
    Array.isArray(value)
    && value.every(item => typeof item === 'string' && item.trim().length > 0)
  );
}

function denied(reason: FinancialPermissionDenialReason): FinancialPermissionDecision {
  return { allowed: false, reason };
}

export function evaluateFinancialPermission(
  grant: FinancialPermissionGrant | null | undefined,
  request: FinancialPermissionRequest | null | undefined,
  nowMs: number,
): FinancialPermissionDecision {
  if (!grant) return denied('missing-grant');
  if (!request || typeof request !== 'object' || Array.isArray(request)
    || typeof request.userId !== 'string' || !request.userId.trim()
    || typeof request.providerId !== 'string' || !request.providerId.trim()
    || typeof request.accountId !== 'string' || !request.accountId.trim()
    || !isFinancialCapability(request.capability)
    || !isFinancialOperation(request.operation)
    || (request.instrumentId !== undefined && (typeof request.instrumentId !== 'string' || !request.instrumentId.trim()))
    || (request.strategyId !== undefined && (typeof request.strategyId !== 'string' || !request.strategyId.trim()))) {
    return denied('invalid-request');
  }
  if (
    typeof grant.id !== 'string' || !grant.id.trim()
    || typeof grant.userId !== 'string' || !grant.userId.trim()
    || typeof grant.providerId !== 'string' || !grant.providerId.trim()
    || typeof grant.accountId !== 'string' || !grant.accountId.trim()
    || !isFinancialCapability(grant.capability)
    || !Number.isFinite(grant.issuedAtMs)
    || !Number.isFinite(grant.expiresAtMs)
    || !Array.isArray(grant.operations)
    || !grant.operations.every(isFinancialOperation)
    || !isOptionalStringList(grant.allowedInstrumentIds)
    || !isOptionalStringList(grant.allowedStrategyIds)
  ) return denied('invalid-grant');
  if (!Number.isFinite(nowMs)) return denied('invalid-time');
  if (grant.revokedAtMs !== undefined && grant.revokedAtMs !== null) return denied('revoked');
  if (grant.issuedAtMs > nowMs) return denied('not-yet-active');
  if (grant.expiresAtMs <= nowMs) return denied('expired');
  if (
    grant.userId !== request.userId
    || grant.providerId !== request.providerId
    || grant.accountId !== request.accountId
  ) return denied('identity-mismatch');
  if (OPERATION_CAPABILITY[request.operation] !== request.capability || grant.capability !== request.capability) {
    return denied('capability-mismatch');
  }
  if (!grant.operations.includes(request.operation)) return denied('operation-not-granted');

  if (AMOUNT_REQUIRED_OPERATIONS.has(request.operation) && !request.amount) return denied('invalid-amount');
  if (request.amount !== undefined) {
    const amount = normalizeFinancialMoney(request.amount);
    if (!amount || compareFinancialDecimals(amount.amount, '0') !== 1) return denied('invalid-amount');
    if (!grant.maxActionAmount) return denied('amount-limit-missing');
    const maximum = normalizeFinancialMoney(grant.maxActionAmount);
    if (!maximum || maximum.currency !== amount.currency) return denied('amount-limit-missing');
    const comparison = compareFinancialMoney(amount, maximum);
    if (comparison === null || comparison > 0) return denied('amount-limit-exceeded');
  }

  if (
    grant.allowedInstrumentIds !== undefined
    && (!request.instrumentId || !grant.allowedInstrumentIds.includes(request.instrumentId))
  ) return denied('instrument-not-granted');
  if (
    grant.allowedStrategyIds !== undefined
    && (!request.strategyId || !grant.allowedStrategyIds.includes(request.strategyId))
  ) return denied('strategy-not-granted');

  return { allowed: true, grantId: grant.id };
}
