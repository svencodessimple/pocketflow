import { describe, expect, it } from 'vitest';

import type { Transaction } from '@/lib/transactions/transactionTypes';

import { calculateBudgetOverview } from './budgetCalculationService';

const createTransaction = (overrides: Partial<Transaction> = {}): Transaction => ({
  id: 'transaction-1',
  workspaceId: 'workspace-1',
  accountId: 'account-1',
  categoryId: 'category-1',
  title: 'Test transaction',
  amount: '25.00',
  type: 'EXPENSE',
  transactionDate: '2026-11-10',
  effectiveDate: '2026-11-10',
  status: 'BOOKED',
  notes: null,
  createdAt: new Date('2026-11-10T12:00:00Z'),
  updatedAt: new Date('2026-11-10T12:00:00Z'),
  ...overrides,
});

const calculate = (transactions: Transaction[], budget = '100.00') =>
  calculateBudgetOverview({
    budget,
    categoryId: 'category-1',
    month: '2026-11-01',
    transactions,
  });

describe('calculateBudgetOverview', () => {
  it('returns the full budget when there are no transactions', () => {
    expect(calculate([])).toEqual({
      budget: '100.00',
      actualSpent: '0.00',
      projectedSpent: '0.00',
      actualRemaining: '100.00',
      projectedRemaining: '100.00',
      utilizationPercentage: 0,
    });
  });

  it('calculates booked expenses as actual and projected spending', () => {
    const result = calculate([
      createTransaction({ amount: '30.00' }),
      createTransaction({
        id: 'transaction-2',
        amount: '20.00',
      }),
    ]);

    expect(result.actualSpent).toBe('50.00');
    expect(result.projectedSpent).toBe('50.00');
    expect(result.actualRemaining).toBe('50.00');
    expect(result.projectedRemaining).toBe('50.00');
    expect(result.utilizationPercentage).toBe(50);
  });

  it('includes planned expenses only in projected spending', () => {
    const result = calculate([
      createTransaction({ amount: '30.00' }),
      createTransaction({
        id: 'transaction-2',
        amount: '20.00',
        status: 'PLANNED',
      }),
    ]);

    expect(result.actualSpent).toBe('30.00');
    expect(result.projectedSpent).toBe('50.00');
    expect(result.actualRemaining).toBe('70.00');
    expect(result.projectedRemaining).toBe('50.00');
    expect(result.utilizationPercentage).toBe(30);
  });

  it('ignores cancelled transactions', () => {
    const result = calculate([
      createTransaction({
        amount: '40.00',
        status: 'CANCELLED',
      }),
    ]);

    expect(result.actualSpent).toBe('0.00');
    expect(result.projectedSpent).toBe('0.00');
  });

  it('does not count income as budget spending', () => {
    const result = calculate([
      createTransaction({
        amount: '100.00',
        type: 'INCOME',
      }),
    ]);

    expect(result.actualSpent).toBe('0.00');
    expect(result.projectedSpent).toBe('0.00');
  });

  it('ignores transactions from another category', () => {
    const result = calculate([
      createTransaction({
        categoryId: 'category-2',
        amount: '80.00',
      }),
    ]);

    expect(result.actualSpent).toBe('0.00');
    expect(result.projectedSpent).toBe('0.00');
  });

  it('uses effectiveDate to determine the budget month', () => {
    const result = calculate([
      createTransaction({
        transactionDate: '2026-10-31',
        effectiveDate: '2026-11-01',
        amount: '25.00',
      }),
      createTransaction({
        id: 'transaction-2',
        transactionDate: '2026-11-30',
        effectiveDate: '2026-12-01',
        amount: '50.00',
      }),
    ]);

    expect(result.actualSpent).toBe('25.00');
    expect(result.projectedSpent).toBe('25.00');
  });

  it('counts credit card expenses like other expenses', () => {
    const result = calculate([
      createTransaction({
        accountId: 'credit-card-account',
        amount: '45.00',
      }),
    ]);

    expect(result.actualSpent).toBe('45.00');
    expect(result.projectedSpent).toBe('45.00');
  });

  it('allows negative remaining budgets when spending exceeds the budget', () => {
    const result = calculate([createTransaction({ amount: '125.00' })], '100.00');

    expect(result.actualRemaining).toBe('-25.00');
    expect(result.projectedRemaining).toBe('-25.00');
    expect(result.utilizationPercentage).toBe(125);
  });
});
