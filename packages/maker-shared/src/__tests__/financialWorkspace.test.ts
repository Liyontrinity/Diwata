import { describe, expect, it } from 'vitest';
import { summarizeFinancialWorkspace } from '../financialWorkspace.js';
import type { FinancialPermissionGrant } from '../financial.js';

const now = 1_800_000_000_000;
const grant = (accountId: string): FinancialPermissionGrant => ({
  id: 'grant-' + accountId,
  userId: 'user-1',
  providerId: 'provider-1',
  accountId,
  capability: 'observe',
  operations: ['balance.read', 'transaction.read'],
  issuedAtMs: now - 1000,
  expiresAtMs: now + 60_000,
});
const source = {
  providerId: 'provider-1',
  recordId: 'record-1',
  observedAtMs: now - 1000,
  fetchedAtMs: now,
  state: 'confirmed' as const,
};

describe('summarizeFinancialWorkspace', () => {
  it('aggregates exact decimal balances and cash flow without floating point', () => {
    const snapshot = {
      userId: 'user-1',
      capturedAtMs: now,
      accounts: [
        { id: 'cash', providerId: 'provider-1', name: 'Cash', kind: 'cash' as const, balance: { amount: '100000000000000000.11', currency: 'PHP' }, source },
        { id: 'debt', providerId: 'provider-1', name: 'Debt', kind: 'bank' as const, balance: { amount: '-0.11', currency: 'PHP' }, source },
      ],
      transactions: [
        { id: 'in', accountId: 'cash', amount: { amount: '0.2', currency: 'PHP' }, direction: 'inflow' as const, occurredAtMs: now, category: 'income', source },
        { id: 'out', accountId: 'cash', amount: { amount: '0.1', currency: 'PHP' }, direction: 'outflow' as const, occurredAtMs: now, category: 'food', source },
      ],
      budgets: [],
      goals: [],
    };
    const result = summarizeFinancialWorkspace(snapshot, [grant('cash'), grant('debt')], now);
    expect(result?.currencies[0]).toEqual({ currency: 'PHP', assets: '100000000000000000.11', liabilities: '0.11', netWorth: '100000000000000000', inflow: '0.2', outflow: '0.1', netCashFlow: '0.1' });
  });

  it('requires an observe grant for every account and its transactions', () => {
    const snapshot = {
      userId: 'user-1',
      capturedAtMs: now,
      accounts: [
        { id: 'cash', providerId: 'provider-1', name: 'Cash', kind: 'cash' as const, balance: { amount: '100.25', currency: 'PHP' }, source },
      ],
      transactions: [
        { id: 'in', accountId: 'cash', amount: { amount: '0.2', currency: 'PHP' }, direction: 'inflow' as const, occurredAtMs: now, category: 'income', source },
        { id: 'out', accountId: 'cash', amount: { amount: '0.1', currency: 'PHP' }, direction: 'outflow' as const, occurredAtMs: now, category: 'food', source },
      ],
      budgets: [],
      goals: [],
    };
    const result = summarizeFinancialWorkspace(snapshot, [grant('cash')], now);
    expect(result?.currencies[0]).toEqual({
      currency: 'PHP',
      assets: '100.25',
      liabilities: '0',
      netWorth: '100.25',
      inflow: '0.2',
      outflow: '0.1',
      netCashFlow: '0.1',
    });
  });

  it('fails closed when permission is missing or expired', () => {
    const snapshot = {
      userId: 'user-1',
      capturedAtMs: now,
      accounts: [
        { id: 'cash', providerId: 'provider-1', name: 'Cash', kind: 'cash' as const, balance: { amount: '1', currency: 'PHP' }, source },
      ],
      transactions: [],
      budgets: [],
      goals: [],
    };
    expect(summarizeFinancialWorkspace(snapshot, null, now)).toBeNull();
    expect(summarizeFinancialWorkspace(snapshot, [{ ...grant('cash'), expiresAtMs: now }], now)).toBeNull();
  });

  it('retains stale, pending, and unknown provenance counts rather than presenting them as confirmed', () => {
    const snapshot = {
      userId: 'user-1',
      capturedAtMs: now,
      accounts: [
        { id: 'stale', providerId: 'provider-1', name: 'Stale', kind: 'cash' as const, balance: { amount: '1', currency: 'PHP' }, source: { ...source, state: 'stale' as const } },
        { id: 'pending', providerId: 'provider-1', name: 'Pending', kind: 'cash' as const, balance: { amount: '2', currency: 'PHP' }, source: { ...source, state: 'pending' as const } },
        { id: 'unknown', providerId: 'provider-1', name: 'Unknown', kind: 'cash' as const, balance: { amount: '3', currency: 'PHP' }, source: { ...source, state: 'unknown' as const } },
      ],
      transactions: [],
      budgets: [],
      goals: [],
    };
    const result = summarizeFinancialWorkspace(snapshot, [grant('stale'), grant('pending'), grant('unknown')], now);
    expect(result?.staleRecordCount).toBe(1);
    expect(result?.pendingRecordCount).toBe(1);
    expect(result?.unknownRecordCount).toBe(1);
  });

  it('fails closed on invalid clock values, transaction directions, and provenance', () => {
    const snapshot = {
      userId: 'user-1',
      capturedAtMs: now,
      accounts: [
        { id: 'cash', providerId: 'provider-1', name: 'Cash', kind: 'cash' as const, balance: { amount: '10', currency: 'PHP' }, source },
      ],
      transactions: [
        { id: 'in', accountId: 'cash', amount: { amount: '1', currency: 'PHP' }, direction: 'inflow' as const, occurredAtMs: now, category: 'income', source },
      ],
      budgets: [],
      goals: [],
    };
    expect(summarizeFinancialWorkspace(snapshot, [grant('cash')], Number.NaN)).toBeNull();
    expect(summarizeFinancialWorkspace({
      ...snapshot,
      transactions: [{ ...snapshot.transactions[0], direction: 'refund' as never }],
    }, [grant('cash')], now)).toBeNull();
    expect(summarizeFinancialWorkspace({
      ...snapshot,
      accounts: [{ ...snapshot.accounts[0], source: { ...source, state: 'verified' as never } }],
    }, [grant('cash')], now)).toBeNull();
    expect(summarizeFinancialWorkspace({
      ...snapshot,
      transactions: [{ ...snapshot.transactions[0], source: { ...source, recordId: ' ' } }],
    }, [grant('cash')], now)).toBeNull();
  });

  it('rejects ambiguous duplicate grants instead of selecting one arbitrarily', () => {
    const snapshot = {
      userId: 'user-1',
      capturedAtMs: now,
      accounts: [
        { id: 'cash', providerId: 'provider-1', name: 'Cash', kind: 'cash' as const, balance: { amount: '10', currency: 'PHP' }, source },
      ],
      transactions: [],
      budgets: [],
      goals: [],
    };
    expect(summarizeFinancialWorkspace(snapshot, [grant('cash'), grant('cash')], now)).toBeNull();
  });

  it('rejects malformed grant collections and duplicate transaction identities', () => {
    const snapshot = {
      userId: 'user-1',
      capturedAtMs: now,
      accounts: [
        { id: 'cash', providerId: 'provider-1', name: 'Cash', kind: 'cash' as const, balance: { amount: '10', currency: 'PHP' }, source },
      ],
      transactions: [
        { id: 'same', accountId: 'cash', amount: { amount: '1', currency: 'PHP' }, direction: 'inflow' as const, occurredAtMs: now, category: 'income', source },
        { id: 'same', accountId: 'cash', amount: { amount: '2', currency: 'PHP' }, direction: 'outflow' as const, occurredAtMs: now, category: 'food', source },
      ],
      budgets: [],
      goals: [],
    };
    expect(summarizeFinancialWorkspace(snapshot, [null as never], now)).toBeNull();
    expect(summarizeFinancialWorkspace(snapshot, [grant('cash')], now)).toBeNull();
  });

  it('excludes stale, pending, and unknown records from confirmed totals', () => {
    const states = ['confirmed', 'stale', 'pending', 'unknown'] as const;
    const accounts = states.map((state, index) => ({
      id: state,
      providerId: 'provider-1',
      name: state,
      kind: 'cash' as const,
      balance: { amount: String((index + 1) * 10), currency: 'PHP' },
      source: { ...source, recordId: 'account-' + state, state },
    }));
    const transactions = states.map((state, index) => ({
      id: state,
      accountId: state,
      amount: { amount: String((index + 1) * 5), currency: 'PHP' },
      direction: 'inflow' as const,
      occurredAtMs: now,
      category: 'income',
      source: { ...source, recordId: 'transaction-' + state, state },
    }));
    const result = summarizeFinancialWorkspace(
      { userId: 'user-1', capturedAtMs: now, accounts, transactions, budgets: [], goals: [] },
      states.map(state => grant(state)),
      now,
    );

    expect(result?.currencies).toEqual([{
      currency: 'PHP',
      assets: '10',
      liabilities: '0',
      netWorth: '10',
      inflow: '5',
      outflow: '0',
      netCashFlow: '5',
    }]);
    expect(result?.staleRecordCount).toBe(2);
    expect(result?.pendingRecordCount).toBe(2);
    expect(result?.unknownRecordCount).toBe(2);
  });

});
