import { describe, expect, it } from 'vitest';
import {
  compareFinancialDecimals,
  compareFinancialMoney,
  evaluateFinancialPermission,
  normalizeFinancialDecimal,
  normalizeFinancialMoney,
  type FinancialPermissionGrant,
  type FinancialPermissionRequest,
} from '../financial';

const grant: FinancialPermissionGrant = {
  id: 'grant-1',
  userId: 'user-1',
  providerId: 'provider-1',
  accountId: 'account-1',
  capability: 'execute',
  operations: ['order.submit'],
  issuedAtMs: 100,
  expiresAtMs: 1_000,
  maxActionAmount: { amount: '2500.00', currency: 'PHP' },
  allowedInstrumentIds: ['BTC-PHP'],
  allowedStrategyIds: ['strategy-1'],
};

const request: FinancialPermissionRequest = {
  userId: 'user-1',
  providerId: 'provider-1',
  accountId: 'account-1',
  capability: 'execute',
  operation: 'order.submit',
  amount: { amount: '1250.50', currency: 'PHP' },
  instrumentId: 'BTC-PHP',
  strategyId: 'strategy-1',
};

describe('financial decimal and money contracts', () => {
  it.each([
    ['00012.3400', '12.34'],
    ['-000.5000', '-0.5'],
    ['-0.000', '0'],
    ['000', '0'],
    ['42', '42'],
  ])('normalizes %s without floating-point conversion', (input, expected) => {
    expect(normalizeFinancialDecimal(input)).toBe(expected);
  });

  it.each([12.34, Number.NaN, '1e3', '1.', '.5', '', '  ', '1'.repeat(65)])('rejects unsafe decimal input %j', (input) => {
    expect(normalizeFinancialDecimal(input)).toBeNull();
  });

  it('compares decimal values exactly across different scales', () => {
    expect(compareFinancialDecimals('0.3', '0.30')).toBe(0);
    expect(compareFinancialDecimals('9007199254740993', '9007199254740992')).toBe(1);
    expect(compareFinancialDecimals('-1.01', '-1.1')).toBe(1);
    expect(compareFinancialDecimals('invalid', '1')).toBeNull();
  });

  it('normalizes money only when amount and currency are valid', () => {
    expect(normalizeFinancialMoney({ amount: '001.2300', currency: 'PHP' })).toEqual({ amount: '1.23', currency: 'PHP' });
    expect(normalizeFinancialMoney({ amount: 1.23, currency: 'PHP' })).toBeNull();
    expect(normalizeFinancialMoney({ amount: '1.23', currency: 'php' })).toBeNull();
    expect(compareFinancialMoney({ amount: '1.20', currency: 'PHP' }, { amount: '1.2', currency: 'PHP' })).toBe(0);
    expect(compareFinancialMoney({ amount: '1.2', currency: 'PHP' }, { amount: '1.2', currency: 'USD' })).toBeNull();
  });
});

describe('financial permission evaluation', () => {
  it('allows only a matching, active, bounded, account-scoped grant', () => {
    expect(evaluateFinancialPermission(grant, request, 500)).toEqual({ allowed: true, grantId: 'grant-1' });
  });

  it('denies missing, malformed, revoked, not-yet-active, and expired grants', () => {
    expect(evaluateFinancialPermission(undefined, request, 500)).toEqual({ allowed: false, reason: 'missing-grant' });
    expect(evaluateFinancialPermission({ ...grant, id: '' }, request, 500)).toEqual({ allowed: false, reason: 'invalid-grant' });
    expect(evaluateFinancialPermission({ ...grant, revokedAtMs: 400 }, request, 500)).toEqual({ allowed: false, reason: 'revoked' });
    expect(evaluateFinancialPermission({ ...grant, issuedAtMs: 600 }, request, 500)).toEqual({ allowed: false, reason: 'not-yet-active' });
    expect(evaluateFinancialPermission({ ...grant, expiresAtMs: 500 }, request, 500)).toEqual({ allowed: false, reason: 'expired' });
  });

  it('denies account, provider, user, capability, and operation mismatches', () => {
    expect(evaluateFinancialPermission(grant, { ...request, accountId: 'other' }, 500)).toEqual({ allowed: false, reason: 'identity-mismatch' });
    expect(evaluateFinancialPermission(grant, { ...request, providerId: 'other' }, 500)).toEqual({ allowed: false, reason: 'identity-mismatch' });
    expect(evaluateFinancialPermission(grant, { ...request, userId: 'other' }, 500)).toEqual({ allowed: false, reason: 'identity-mismatch' });
    expect(evaluateFinancialPermission(grant, { ...request, capability: 'observe' }, 500)).toEqual({ allowed: false, reason: 'capability-mismatch' });
    expect(evaluateFinancialPermission(grant, { ...request, operation: 'transfer.submit' }, 500)).toEqual({ allowed: false, reason: 'operation-not-granted' });
  });

  it('denies missing or exceeded amount limits and currency mismatches', () => {
    expect(evaluateFinancialPermission(grant, { ...request, amount: undefined }, 500)).toEqual({ allowed: false, reason: 'invalid-amount' });
    expect(evaluateFinancialPermission({ ...grant, maxActionAmount: undefined }, request, 500)).toEqual({ allowed: false, reason: 'amount-limit-missing' });
    expect(evaluateFinancialPermission(grant, { ...request, amount: { amount: '2500.01', currency: 'PHP' } }, 500)).toEqual({ allowed: false, reason: 'amount-limit-exceeded' });
    expect(evaluateFinancialPermission(grant, { ...request, amount: { amount: '10', currency: 'USD' } }, 500)).toEqual({ allowed: false, reason: 'amount-limit-missing' });
  });

  it('denies instruments and strategies outside the grant', () => {
    expect(evaluateFinancialPermission(grant, { ...request, instrumentId: 'ETH-PHP' }, 500)).toEqual({ allowed: false, reason: 'instrument-not-granted' });
    expect(evaluateFinancialPermission(grant, { ...request, strategyId: 'strategy-2' }, 500)).toEqual({ allowed: false, reason: 'strategy-not-granted' });
  });

  it('does not allow an observation grant to submit an order', () => {
    const readGrant: FinancialPermissionGrant = {
      ...grant,
      capability: 'observe',
      operations: ['quote.read'],
    };
    expect(evaluateFinancialPermission(readGrant, { ...request, capability: 'execute', operation: 'order.submit' }, 500))
      .toEqual({ allowed: false, reason: 'capability-mismatch' });
  });
  it('fails closed on malformed runtime requests, grants, and clock values', () => {
    expect(evaluateFinancialPermission(grant, null, 500)).toEqual({ allowed: false, reason: 'invalid-request' });
    expect(evaluateFinancialPermission({
      ...grant,
      operations: ['order.submit', 'unlisted'] as unknown as FinancialPermissionGrant['operations'],
    }, request, 500)).toEqual({ allowed: false, reason: 'invalid-grant' });
    expect(evaluateFinancialPermission({
      ...grant,
      allowedInstrumentIds: [null] as unknown as readonly string[],
    }, request, 500)).toEqual({ allowed: false, reason: 'invalid-grant' });
    expect(evaluateFinancialPermission(grant, request, Number.NaN)).toEqual({ allowed: false, reason: 'invalid-time' });
  });

});
