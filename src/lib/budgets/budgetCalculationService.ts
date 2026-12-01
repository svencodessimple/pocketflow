import type { Transaction } from '@/lib/transactions/transactionTypes';

export interface BudgetOverview {
  budget: string;
  actualSpent: string;
  projectedSpent: string;
  actualRemaining: string;
  projectedRemaining: string;
  utilizationPercentage: number;
}

interface CalculateBudgetOverviewInput {
  budget: string;
  categoryId: string;
  month: string;
  transactions: Transaction[];
}

function toCents(amount: string): number {
  const [whole, fraction = ''] = amount.split('.');
  const normalizedFraction = fraction.padEnd(2, '0');

  return Number(whole) * 100 + Number(normalizedFraction);
}

function toMoney(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function calculateBudgetOverview({
  budget,
  categoryId,
  month,
  transactions,
}: CalculateBudgetOverviewInput): BudgetOverview {
  const budgetCents = toCents(budget);

  const nextMonth = new Date(`${month}T00:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);

  const nextMonthDate = nextMonth.toISOString().slice(0, 10);

  const relevantTransactions = transactions.filter((transaction) => {
    return (
      transaction.categoryId === categoryId &&
      transaction.type === 'EXPENSE' &&
      transaction.status !== 'CANCELLED' &&
      transaction.effectiveDate >= month &&
      transaction.effectiveDate < nextMonthDate
    );
  });

  const actualSpentCents = relevantTransactions
    .filter((transaction) => transaction.status === 'BOOKED')
    .reduce((total, transaction) => {
      return total + toCents(transaction.amount);
    }, 0);

  const projectedSpentCents = relevantTransactions.reduce((total, transaction) => {
    return total + toCents(transaction.amount);
  }, 0);

  return {
    budget: toMoney(budgetCents),
    actualSpent: toMoney(actualSpentCents),
    projectedSpent: toMoney(projectedSpentCents),
    actualRemaining: toMoney(budgetCents - actualSpentCents),
    projectedRemaining: toMoney(budgetCents - projectedSpentCents),
    utilizationPercentage:
      budgetCents === 0 ? 0 : Math.round((actualSpentCents / budgetCents) * 10000) / 100,
  };
}
