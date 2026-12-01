import { beforeEach, describe, expect, it, vi } from 'vitest';

const { connectMock } = vi.hoisted(() => ({
  connectMock: vi.fn(),
}));

vi.mock('@/lib/db/pool', () => ({
  db: {
    connect: connectMock,
  },
}));

import { getMonthlyBudgetOverview } from './budgetOverviewService';

describe('getMonthlyBudgetOverview', () => {
  const queryMock = vi.fn();
  const releaseMock = vi.fn();

  const baseInput = {
    workspaceId: 'workspace-123',
    month: '2026-11-01',
  };

  const budgetRows = [
    {
      id: 'budget-1',
      workspaceId: 'workspace-123',
      categoryId: 'category-1',
      categoryName: 'Lebensmittel',
      month: '2026-11-01',
      amount: '300.00',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'budget-2',
      workspaceId: 'workspace-123',
      categoryId: 'category-2',
      categoryName: 'Freizeit',
      month: '2026-11-01',
      amount: '150.00',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const transactionRows = [
    {
      id: 'transaction-1',
      workspaceId: 'workspace-123',
      accountId: 'account-1',
      categoryId: 'category-1',
      title: 'Supermarkt',
      amount: '50.00',
      type: 'EXPENSE',
      transactionDate: '2026-11-05',
      effectiveDate: '2026-11-05',
      status: 'BOOKED',
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'transaction-2',
      workspaceId: 'workspace-123',
      accountId: 'account-1',
      categoryId: 'category-1',
      title: 'Geplanter Einkauf',
      amount: '25.00',
      type: 'EXPENSE',
      transactionDate: '2026-11-10',
      effectiveDate: '2026-11-10',
      status: 'PLANNED',
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  beforeEach(() => {
    connectMock.mockReset();
    queryMock.mockReset();
    releaseMock.mockReset();

    connectMock.mockResolvedValue({
      query: queryMock,
      release: releaseMock,
    });
  });

  it('returns budget overviews for all categories', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: budgetRows })
      .mockResolvedValueOnce({ rows: transactionRows });

    const result = await getMonthlyBudgetOverview(baseInput);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      budgetId: 'budget-1',
      categoryId: 'category-1',
      categoryName: 'Lebensmittel',
      month: '2026-11-01',
      budget: '300.00',
      actualSpent: '50.00',
      projectedSpent: '75.00',
      actualRemaining: '250.00',
      projectedRemaining: '225.00',
      utilizationPercentage: 16.67,
    });
    expect(result[1]).toEqual({
      budgetId: 'budget-2',
      categoryId: 'category-2',
      categoryName: 'Freizeit',
      month: '2026-11-01',
      budget: '150.00',
      actualSpent: '0.00',
      projectedSpent: '0.00',
      actualRemaining: '150.00',
      projectedRemaining: '150.00',
      utilizationPercentage: 0,
    });

    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('loads budgets and transactions for the requested workspace and month', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: budgetRows })
      .mockResolvedValueOnce({ rows: transactionRows });

    await getMonthlyBudgetOverview(baseInput);

    expect(queryMock).toHaveBeenNthCalledWith(1, expect.stringContaining('FROM monthly_budgets'), [
      baseInput.workspaceId,
      baseInput.month,
    ]);

    expect(queryMock).toHaveBeenNthCalledWith(2, expect.stringContaining('FROM transactions'), [
      baseInput.workspaceId,
      baseInput.month,
      '2026-12-01',
    ]);
  });

  it('returns empty results when the workspace has no budgets', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });

    const result = await getMonthlyBudgetOverview(baseInput);

    expect(result).toEqual([]);
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('returns budgets with zero spending when there are no transactions', async () => {
    queryMock.mockResolvedValueOnce({ rows: [budgetRows[0]] }).mockResolvedValueOnce({ rows: [] });

    const result = await getMonthlyBudgetOverview(baseInput);

    expect(result[0]).toMatchObject({
      budget: '300.00',
      actualSpent: '0.00',
      projectedSpent: '0.00',
      actualRemaining: '300.00',
      projectedRemaining: '300.00',
      utilizationPercentage: 0,
    });
  });

  it.each([
    ['empty workspace ID', { workspaceId: '' }],
    ['invalid month', { month: '2026-13-01' }],
    ['invalid calendar date', { month: '2026-02-30' }],
    ['month not starting on the first day', { month: '2026-11-15' }],
    ['missing month', { month: '' }],
  ])('rejects %s', async (_description, overrides) => {
    await expect(
      getMonthlyBudgetOverview({
        ...baseInput,
        ...overrides,
      }),
    ).rejects.toThrow();

    expect(connectMock).not.toHaveBeenCalled();
  });

  it('releases the connection when a database query fails', async () => {
    queryMock.mockRejectedValueOnce(new Error('Database query failed'));

    await expect(getMonthlyBudgetOverview(baseInput)).rejects.toThrow('Database query failed');

    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('releases the connection when connecting fails', async () => {
    connectMock.mockRejectedValueOnce(new Error('Connection failed'));

    await expect(getMonthlyBudgetOverview(baseInput)).rejects.toThrow('Connection failed');

    expect(releaseMock).not.toHaveBeenCalled();
  });
});
