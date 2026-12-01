import 'server-only';

import { db } from '@/lib/db/pool';

import type { Transaction } from '@/lib/transactions/transactionTypes';

import { calculateBudgetOverview } from './budgetCalculationService';
import type { BudgetOverview } from './budgetCalculationService';

interface BudgetOverviewRow {
  id: string;
  workspaceId: string;
  categoryId: string;
  categoryName: string;
  month: string;
  amount: string;
  createdAt: Date;
  updatedAt: Date;
}

type TransactionRow = Transaction;

export interface MonthlyBudgetOverview extends BudgetOverview {
  budgetId: string;
  categoryId: string;
  categoryName: string;
  month: string;
}

interface GetMonthlyBudgetOverviewInput {
  workspaceId: string;
  month: string;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function getNextMonth(month: string): string {
  const date = new Date(`${month}T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);

  return date.toISOString().slice(0, 10);
}

function validateInput(input: GetMonthlyBudgetOverviewInput): void {
  if (!input.workspaceId?.trim()) {
    throw new Error('Invalid workspace ID');
  }

  if (!isValidDate(input.month) || !input.month.endsWith('-01')) {
    throw new Error('Invalid budget month');
  }
}

export async function getMonthlyBudgetOverview(
  input: GetMonthlyBudgetOverviewInput,
): Promise<MonthlyBudgetOverview[]> {
  validateInput(input);

  const nextMonth = getNextMonth(input.month);
  const client = await db.connect();

  try {
    const budgetResult = await client.query<BudgetOverviewRow>(
      `SELECT
                mb.id,
                mb.workspace_id AS "workspaceId",
                mb.category_id AS "categoryId",
                c.name AS "categoryName",
                mb.month::text AS month,
                mb.amount::text AS amount,
                mb.created_at AS "createdAt",
                mb.updated_at AS "updatedAt"
             FROM monthly_budgets mb
             INNER JOIN categories c
                ON c.id = mb.category_id
                AND c.workspace_id = mb.workspace_id
             WHERE mb.workspace_id = $1
                AND mb.month = $2
             ORDER BY c.name ASC`,
      [input.workspaceId, input.month],
    );

    const transactionResult = await client.query<TransactionRow>(
      `SELECT
                id,
                workspace_id AS "workspaceId",
                account_id AS "accountId",
                category_id AS "categoryId",
                title,
                amount::text AS amount,
                type,
                transaction_date::text AS "transactionDate",
                effective_date::text AS "effectiveDate",
                status,
                notes,
                created_at AS "createdAt",
                updated_at AS "updatedAt"
             FROM transactions
             WHERE workspace_id = $1
                AND effective_date >= $2
                AND effective_date < $3`,
      [input.workspaceId, input.month, nextMonth],
    );

    return budgetResult.rows.map((budget) => ({
      budgetId: budget.id,
      categoryId: budget.categoryId,
      categoryName: budget.categoryName,
      month: budget.month,
      ...calculateBudgetOverview({
        budget: budget.amount,
        categoryId: budget.categoryId,
        month: budget.month,
        transactions: transactionResult.rows,
      }),
    }));
  } finally {
    client.release();
  }
}
