import {
  compareFinancialDecimals,
  evaluateFinancialPermission,
  normalizeFinancialMoney,
  type FinancialMoney,
  type FinancialPermissionGrant,
  type FinancialRecordSource,
} from './financial.js';

export interface FinancialAccount {
  id: string;
  providerId: string;
  name: string;
  kind: 'cash' | 'bank' | 'brokerage' | 'crypto' | 'other';
  balance: FinancialMoney;
  source: FinancialRecordSource;
}
export interface FinancialTransaction {
  id: string;
  accountId: string;
  amount: FinancialMoney;
  direction: 'inflow' | 'outflow';
  occurredAtMs: number;
  category: string;
  source: FinancialRecordSource;
}
export interface FinancialBudget {
  id: string;
  category: string;
  limit: FinancialMoney;
  spent: FinancialMoney;
}
export interface FinancialGoal {
  id: string;
  name: string;
  target: FinancialMoney;
  current: FinancialMoney;
  dueAtMs?: number;
}
export interface FinancialWorkspaceSnapshot {
  userId: string;
  accounts: readonly FinancialAccount[];
  transactions: readonly FinancialTransaction[];
  budgets: readonly FinancialBudget[];
  goals: readonly FinancialGoal[];
  capturedAtMs: number;
}
export interface FinancialCurrencySummary {
  currency: string;
  assets: string;
  liabilities: string;
  netWorth: string;
  inflow: string;
  outflow: string;
  netCashFlow: string;
}
export interface FinancialWorkspaceSummary {
  currencies: readonly FinancialCurrencySummary[];
  accountCount: number;
  transactionCount: number;
  staleRecordCount: number;
  pendingRecordCount: number;
  unknownRecordCount: number;
}

const ACCOUNT_KINDS = new Set(['cash', 'bank', 'brokerage', 'crypto', 'other']);
const SOURCE_STATES = new Set(['confirmed', 'pending', 'stale', 'unknown']);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isRecordSource(value: unknown, expectedProviderId: string): value is FinancialRecordSource {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const source = value as Partial<FinancialRecordSource>;
  return isNonEmptyString(source.providerId)
    && source.providerId === expectedProviderId
    && isNonEmptyString(source.recordId)
    && Number.isFinite(source.observedAtMs)
    && Number.isFinite(source.fetchedAtMs)
    && typeof source.state === 'string'
    && SOURCE_STATES.has(source.state);
}

function decimalParts(value: string): { coefficient: bigint; scale: number } | null {
  const normalized = normalizeFinancialMoney({ amount: value, currency: 'XXX' });
  if (!normalized) return null;
  const negative = normalized.amount.startsWith('-');
  const unsigned = negative ? normalized.amount.slice(1) : normalized.amount;
  const [whole, fraction = ''] = unsigned.split('.');
  const coefficient = BigInt(whole + fraction);
  return { coefficient: negative ? -coefficient : coefficient, scale: fraction.length };
}
function formatDecimal(coefficient: bigint, scale: number): string {
  const negative = coefficient < 0n;
  const digits = (negative ? -coefficient : coefficient).toString().padStart(scale + 1, '0');
  const whole = scale ? digits.slice(0, -scale) : digits;
  const fraction = scale ? digits.slice(-scale).replace(/0+$/, '') : '';
  return (negative ? '-' : '') + whole + (fraction ? '.' + fraction : '');
}
function addDecimals(left: string, right: string): string | null {
  const a = decimalParts(left);
  const b = decimalParts(right);
  if (!a || !b) return null;
  const scale = Math.max(a.scale, b.scale);
  const total = a.coefficient * (10n ** BigInt(scale - a.scale))
    + b.coefficient * (10n ** BigInt(scale - b.scale));
  return formatDecimal(total, scale);
}
function subtractDecimals(left: string, right: string): string | null {
  return addDecimals(left, right.startsWith('-') ? right.slice(1) : '-' + right);
}
function addMoney(left: FinancialMoney, right: FinancialMoney): FinancialMoney | null {
  if (left.currency !== right.currency) return null;
  const amount = addDecimals(left.amount, right.amount);
  return amount === null ? null : { amount, currency: left.currency };
}
function zero(currency: string): FinancialMoney { return { amount: '0', currency }; }
function sourceCounts(snapshot: FinancialWorkspaceSnapshot): { stale: number; pending: number; unknown: number } {
  const sources = [...snapshot.accounts.map(item => item.source), ...snapshot.transactions.map(item => item.source)];
  return {
    stale: sources.filter(source => source.state === 'stale').length,
    pending: sources.filter(source => source.state === 'pending').length,
    unknown: sources.filter(source => source.state === 'unknown').length,
  };
}

export function summarizeFinancialWorkspace(
  snapshot: FinancialWorkspaceSnapshot,
  grants: readonly FinancialPermissionGrant[] | null | undefined,
  nowMs: number,
): FinancialWorkspaceSummary | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)
    || !isNonEmptyString(snapshot.userId) || !Number.isFinite(nowMs)
    || !Number.isFinite(snapshot.capturedAtMs) || !Array.isArray(snapshot.accounts)
    || !Array.isArray(snapshot.transactions) || !Array.isArray(snapshot.budgets)
    || !Array.isArray(snapshot.goals) || (grants !== null && grants !== undefined && !Array.isArray(grants))) return null;

  const grantsByAccountId = new Map<string, FinancialPermissionGrant>();
  for (const grant of grants ?? []) {
    if (!grant || typeof grant !== 'object' || Array.isArray(grant)
      || !isNonEmptyString(grant.accountId) || grantsByAccountId.has(grant.accountId)) return null;
    grantsByAccountId.set(grant.accountId, grant);
  }

  const accountsById = new Map<string, FinancialAccount>();
  const accountIds = new Set<string>();
  for (const account of snapshot.accounts) {
    if (!account || typeof account !== 'object' || Array.isArray(account)
      || !isNonEmptyString(account.id) || !isNonEmptyString(account.providerId)
      || !isNonEmptyString(account.name) || !ACCOUNT_KINDS.has(account.kind)
      || accountIds.has(account.id) || !normalizeFinancialMoney(account.balance)
      || !isRecordSource(account.source, account.providerId)) return null;
    accountIds.add(account.id);
    accountsById.set(account.id, account);
    const accountGrant = grantsByAccountId.get(account.id);
    if (!accountGrant) return null;
    const decision = evaluateFinancialPermission(accountGrant, {
      userId: snapshot.userId, providerId: account.providerId, accountId: account.id,
      capability: 'observe', operation: 'balance.read',
    }, nowMs);
    if (!decision.allowed) return null;
  }

  const transactionIds = new Set<string>();
  for (const transaction of snapshot.transactions) {
    if (!transaction || typeof transaction !== 'object' || Array.isArray(transaction)
      || !isNonEmptyString(transaction.id) || !isNonEmptyString(transaction.accountId)
      || transactionIds.has(transaction.accountId + '\\u0000' + transaction.id)
      || (transaction.direction !== 'inflow' && transaction.direction !== 'outflow')
      || !Number.isFinite(transaction.occurredAtMs) || !isNonEmptyString(transaction.category)
      || !normalizeFinancialMoney(transaction.amount)) return null;
    const account = accountsById.get(transaction.accountId);
    if (!account || !isRecordSource(transaction.source, account.providerId)) return null;
    const amount = normalizeFinancialMoney(transaction.amount);
    if (!amount || compareFinancialDecimals(amount.amount, '0') === -1) return null;
    transactionIds.add(transaction.accountId + '\\u0000' + transaction.id);
    const accountGrant = grantsByAccountId.get(account.id);
    if (!accountGrant) return null;
    const decision = evaluateFinancialPermission(accountGrant, {
      userId: snapshot.userId, providerId: account.providerId, accountId: account.id,
      capability: 'observe', operation: 'transaction.read',
    }, nowMs);
    if (!decision.allowed) return null;
  }

  const currencies = new Set<string>();
  for (const account of snapshot.accounts) currencies.add(account.balance.currency);
  for (const transaction of snapshot.transactions) currencies.add(transaction.amount.currency);
  const summaries: FinancialCurrencySummary[] = [];

  for (const currency of [...currencies].sort()) {
    let assets = zero(currency);
    let liabilities = zero(currency);
    let inflow = zero(currency);
    let outflow = zero(currency);
    for (const account of snapshot.accounts) {
      // Stale, pending, and unknown balances are visible through provenance counts,
      // but must not be mixed into the confirmed financial position.
      if (account.balance.currency !== currency || account.source.state !== 'confirmed') continue;
      const liability = compareFinancialDecimals(account.balance.amount, '0') === -1;
      const amount = liability ? account.balance.amount.slice(1) : account.balance.amount;
      const next = addMoney(liability ? liabilities : assets, { amount, currency });
      if (!next) return null;
      if (liability) liabilities = next; else assets = next;
    }
    for (const transaction of snapshot.transactions) {
      // Only provider-confirmed transactions contribute to confirmed cash flow.
      if (transaction.amount.currency !== currency || transaction.source.state !== 'confirmed') continue;
      const amount = normalizeFinancialMoney(transaction.amount);
      if (!amount) return null;
      const next = addMoney(transaction.direction === 'inflow' ? inflow : outflow, amount);
      if (!next) return null;
      if (transaction.direction === 'inflow') inflow = next; else outflow = next;
    }
    const netWorth = subtractDecimals(assets.amount, liabilities.amount);
    const netCashFlow = subtractDecimals(inflow.amount, outflow.amount);
    if (netWorth === null || netCashFlow === null) return null;
    summaries.push({ currency, assets: assets.amount, liabilities: liabilities.amount,
      netWorth, inflow: inflow.amount, outflow: outflow.amount, netCashFlow });
  }
  const counts = sourceCounts(snapshot);
  return { currencies: summaries, accountCount: snapshot.accounts.length,
    transactionCount: snapshot.transactions.length, staleRecordCount: counts.stale,
    pendingRecordCount: counts.pending, unknownRecordCount: counts.unknown };
}
