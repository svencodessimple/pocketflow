import { beforeEach, describe, expect, it, vi } from 'vitest';

const { connectMock } = vi.hoisted(() => ({
  connectMock: vi.fn(),
}));

vi.mock('@/lib/db/pool', () => ({
  db: {
    connect: connectMock,
  },
}));

import { createTransaction, getTransactions, updateTransaction } from './transactionService';

describe('createTransaction', () => {
  const queryMock = vi.fn();
  const releaseMock = vi.fn();

  const baseInput = {
    workspaceId: 'workspace-123',
    accountId: 'account-123',
    title: 'Miete',
    amount: 850,
    type: 'EXPENSE' as const,
    transactionDate: '2026-11-01',
  };

  const account = {
    id: baseInput.accountId,
    type: 'GIRO',
    isActive: true,
  };

  const transaction = {
    id: 'transaction-123',
    workspaceId: baseInput.workspaceId,
    accountId: baseInput.accountId,
    categoryId: null,
    title: baseInput.title,
    amount: '850.00',
    type: baseInput.type,
    transactionDate: '2026-11-01',
    effectiveDate: '2026-11-01',
    status: 'PLANNED',
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    connectMock.mockReset();
    queryMock.mockReset();
    releaseMock.mockReset();

    connectMock.mockResolvedValue({
      query: queryMock,
      release: releaseMock,
    });
  });

  it('creates a transaction with default status and effective date', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [account] })
      .mockResolvedValueOnce({ rows: [transaction] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await createTransaction(baseInput);

    expect(result).toEqual(transaction);
    expect(queryMock).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(queryMock).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('INSERT INTO transactions'),
      [
        baseInput.workspaceId,
        baseInput.accountId,
        null,
        baseInput.title,
        baseInput.amount,
        baseInput.type,
        baseInput.transactionDate,
        baseInput.transactionDate,
        'PLANNED',
        null,
      ],
    );
    expect(queryMock).toHaveBeenNthCalledWith(4, 'COMMIT');
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('uses an explicitly provided effective date', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [account] })
      .mockResolvedValueOnce({
        rows: [{ ...transaction, effectiveDate: '2026-11-05' }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await createTransaction({
      ...baseInput,
      effectiveDate: '2026-11-05',
    });

    expect(result.effectiveDate).toBe('2026-11-05');
  });

  it.each(['INCOME', 'EXPENSE'] as const)('creates a transaction of type %s', async (type) => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [account] })
      .mockResolvedValueOnce({ rows: [{ ...transaction, type }] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await createTransaction({
      ...baseInput,
      type,
    });

    expect(result.type).toBe(type);
  });

  it.each(['PLANNED', 'BOOKED', 'CANCELLED'] as const)(
    'creates a transaction with status %s',
    async (status) => {
      queryMock
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [account] })
        .mockResolvedValueOnce({ rows: [{ ...transaction, status }] })
        .mockResolvedValueOnce({ rows: [] });

      const result = await createTransaction({
        ...baseInput,
        status,
      });

      expect(result.status).toBe(status);
    },
  );

  it('creates a transaction with a category', async () => {
    const category = {
      id: 'category-123',
      type: 'EXPENSE',
      isActive: true,
    };

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [account] })
      .mockResolvedValueOnce({ rows: [category] })
      .mockResolvedValueOnce({
        rows: [{ ...transaction, categoryId: category.id }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await createTransaction({
      ...baseInput,
      categoryId: category.id,
    });

    expect(result.categoryId).toBe(category.id);
  });

  it('creates a transaction with notes', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [account] })
      .mockResolvedValueOnce({
        rows: [{ ...transaction, notes: 'Monatliche Zahlung' }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await createTransaction({
      ...baseInput,
      notes: 'Monatliche Zahlung',
    });

    expect(result.notes).toBe('Monatliche Zahlung');
  });

  it.each([
    ['missing workspace ID', { workspaceId: '' }],
    ['missing account ID', { accountId: '' }],
    ['empty title', { title: '   ' }],
    ['invalid type', { type: 'INVALID' }],
    ['zero amount', { amount: 0 }],
    ['negative amount', { amount: -10 }],
    ['non-finite amount', { amount: Number.NaN }],
    ['amount with more than two decimals', { amount: 1.155 }],
    ['amount exceeding database precision', { amount: 1_000_000_000_000 }],
    ['missing transaction date', { transactionDate: '' }],
    ['invalid transaction date', { transactionDate: '2026-02-30' }],
    ['invalid date format', { transactionDate: '01.11.2026' }],
    ['invalid effective date', { effectiveDate: '2026-02-30' }],
    ['invalid status', { status: 'INVALID' }],
  ])('rejects %s', async (_description, overrides) => {
    await expect(
      createTransaction({
        ...baseInput,
        ...overrides,
      } as Parameters<typeof createTransaction>[0]),
    ).rejects.toThrow();

    expect(connectMock).not.toHaveBeenCalled();
  });

  it.each([['inactive account', { ...account, isActive: false }]])(
    'rejects an %s',
    async (_description, accountResult) => {
      queryMock
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [accountResult] })
        .mockResolvedValueOnce({ rows: [] });

      await expect(createTransaction(baseInput)).rejects.toThrow();

      expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
      expect(releaseMock).toHaveBeenCalledOnce();
    },
  );

  it('rejects an account that does not exist in the workspace', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(createTransaction(baseInput)).rejects.toThrow();

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
  });

  it.each([
    ['inactive category', { type: 'EXPENSE', isActive: false }],
    ['wrong category type', { type: 'INCOME', isActive: true }],
  ])('rejects a category with %s', async (_description, category) => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [account] })
      .mockResolvedValueOnce({
        rows: [{ id: 'category-123', ...category }],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      createTransaction({
        ...baseInput,
        categoryId: 'category-123',
      }),
    ).rejects.toThrow();

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
  });

  it('rejects a category that does not exist in the workspace', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [account] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      createTransaction({
        ...baseInput,
        categoryId: 'foreign-category-123',
      }),
    ).rejects.toThrow();

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
  });

  it('rolls back and rethrows database errors', async () => {
    const databaseError = new Error('Database insert failed');

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [account] })
      .mockRejectedValueOnce(databaseError)
      .mockResolvedValueOnce({ rows: [] });

    await expect(createTransaction(baseInput)).rejects.toThrow('Database insert failed');

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('releases the connection when connecting fails', async () => {
    connectMock.mockRejectedValueOnce(new Error('Connection failed'));

    await expect(createTransaction(baseInput)).rejects.toThrow('Connection failed');

    expect(releaseMock).not.toHaveBeenCalled();
  });
});

describe('getTransactions', () => {
  const queryMock = vi.fn();
  const releaseMock = vi.fn();

  const baseInput = {
    workspaceId: 'workspace-123',
  };

  const transactions = [
    {
      id: 'transaction-123',
      workspaceId: 'workspace-123',
      accountId: 'account-123',
      categoryId: 'category-123',
      title: 'Miete',
      amount: '850.00',
      type: 'EXPENSE',
      transactionDate: '2026-11-01',
      effectiveDate: '2026-11-01',
      status: 'BOOKED',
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

  it('returns transactions for a workspace', async () => {
    queryMock.mockResolvedValueOnce({ rows: transactions });

    const result = await getTransactions(baseInput);

    expect(result).toEqual(transactions);
    expect(queryMock).toHaveBeenCalledOnce();
    expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('WHERE workspace_id = $1'), [
      'workspace-123',
    ]);
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('returns an empty array when no transactions exist', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });

    const result = await getTransactions(baseInput);

    expect(result).toEqual([]);
  });

  it('filters by account', async () => {
    queryMock.mockResolvedValueOnce({ rows: transactions });

    await getTransactions({
      ...baseInput,
      accountId: 'account-123',
    });

    expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('account_id = $2'), [
      'workspace-123',
      'account-123',
    ]);
  });

  it('filters by category', async () => {
    queryMock.mockResolvedValueOnce({ rows: transactions });

    await getTransactions({
      ...baseInput,
      categoryId: 'category-123',
    });

    expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('category_id = $2'), [
      'workspace-123',
      'category-123',
    ]);
  });

  it.each(['PLANNED', 'BOOKED', 'CANCELLED'] as const)('filters by status %s', async (status) => {
    queryMock.mockResolvedValueOnce({ rows: transactions });

    await getTransactions({
      ...baseInput,
      status,
    });

    expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('status = $2'), [
      'workspace-123',
      status,
    ]);
  });

  it('filters by effective date range inclusively', async () => {
    queryMock.mockResolvedValueOnce({ rows: transactions });

    await getTransactions({
      ...baseInput,
      fromEffectiveDate: '2026-11-01',
      toEffectiveDate: '2026-11-30',
    });

    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('effective_date >= $2'),
      expect.arrayContaining(['workspace-123', '2026-11-01', '2026-11-30']),
    );

    const [sql] = queryMock.mock.calls[0];

    expect(sql).toContain('effective_date <= $3');
  });

  it('combines multiple filters', async () => {
    queryMock.mockResolvedValueOnce({ rows: transactions });

    await getTransactions({
      workspaceId: 'workspace-123',
      accountId: 'account-123',
      categoryId: 'category-123',
      status: 'BOOKED',
    });

    expect(queryMock).toHaveBeenCalledWith(expect.any(String), [
      'workspace-123',
      'account-123',
      'category-123',
      'BOOKED',
    ]);
  });

  it('sorts transactions by effective date descending', async () => {
    queryMock.mockResolvedValueOnce({ rows: transactions });

    await getTransactions(baseInput);

    const [sql] = queryMock.mock.calls[0];

    expect(sql).toMatch(/ORDER BY effective_date DESC/i);
  });

  it.each([
    ['empty workspace ID', { workspaceId: '' }],
    ['empty account ID', { accountId: '' }],
    ['empty category ID', { categoryId: '' }],
    ['invalid status', { status: 'INVALID' }],
    ['invalid start date', { fromEffectiveDate: '2026-02-30' }],
    ['invalid end date', { toEffectiveDate: '01.11.2026' }],
    [
      'start date after end date',
      {
        fromEffectiveDate: '2026-11-30',
        toEffectiveDate: '2026-11-01',
      },
    ],
  ])('rejects %s', async (_description, overrides) => {
    await expect(
      getTransactions({
        ...baseInput,
        ...overrides,
      } as Parameters<typeof getTransactions>[0]),
    ).rejects.toThrow();

    expect(connectMock).not.toHaveBeenCalled();
  });

  it('releases the connection when a query fails', async () => {
    queryMock.mockRejectedValueOnce(new Error('Database query failed'));

    await expect(getTransactions(baseInput)).rejects.toThrow('Database query failed');

    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('does not release a connection when connecting fails', async () => {
    connectMock.mockRejectedValueOnce(new Error('Connection failed'));

    await expect(getTransactions(baseInput)).rejects.toThrow('Connection failed');

    expect(releaseMock).not.toHaveBeenCalled();
  });
});

describe('updateTransaction', () => {
  const queryMock = vi.fn();
  const releaseMock = vi.fn();

  const baseInput = {
    transactionId: 'transaction-123',
    workspaceId: 'workspace-123',
  };

  const transaction = {
    id: 'transaction-123',
    workspaceId: 'workspace-123',
    accountId: 'account-123',
    categoryId: null,
    title: 'Miete',
    amount: '850.00',
    type: 'EXPENSE',
    transactionDate: '2026-11-01',
    effectiveDate: '2026-11-01',
    status: 'PLANNED',
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    connectMock.mockReset();
    queryMock.mockReset();
    releaseMock.mockReset();

    connectMock.mockResolvedValue({
      query: queryMock,
      release: releaseMock,
    });
  });

  it('updates the transaction status', async () => {
    const updated = { ...transaction, status: 'BOOKED' };

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [transaction] })
      .mockResolvedValueOnce({ rows: [updated] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await updateTransaction({
      ...baseInput,
      status: 'BOOKED',
    });

    expect(result).toEqual(updated);
    expect(queryMock).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('FOR UPDATE'), [
      'transaction-123',
      'workspace-123',
    ]);
    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE transactions'),
      expect.any(Array),
    );
    expect(queryMock).toHaveBeenLastCalledWith('COMMIT');
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('updates only the provided fields', async () => {
    const updated = { ...transaction, title: 'Neue Miete' };

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [transaction] })
      .mockResolvedValueOnce({ rows: [updated] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await updateTransaction({
      ...baseInput,
      title: 'Neue Miete',
    });

    expect(result.title).toBe('Neue Miete');

    const [sql, values] = queryMock.mock.calls[2];

    expect(sql).toContain('title =');
    expect(sql).not.toContain('amount =');
    expect(values).toContain('Neue Miete');
  });

  it('allows clearing the category and notes', async () => {
    const existing = {
      ...transaction,
      categoryId: 'category-123',
      notes: 'Alte Notiz',
    };

    const updated = {
      ...existing,
      categoryId: null,
      notes: null,
    };

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [existing] })
      .mockResolvedValueOnce({ rows: [updated] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await updateTransaction({
      ...baseInput,
      categoryId: null,
      notes: null,
    });

    expect(result.categoryId).toBeNull();
    expect(result.notes).toBeNull();
  });

  it('updates the account after validating it', async () => {
    const updated = { ...transaction, accountId: 'account-456' };

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [transaction] })
      .mockResolvedValueOnce({
        rows: [{ id: 'account-456', isActive: true }],
      })
      .mockResolvedValueOnce({ rows: [updated] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await updateTransaction({
      ...baseInput,
      accountId: 'account-456',
    });

    expect(result.accountId).toBe('account-456');
  });

  it('rejects an inactive account', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [transaction] })
      .mockResolvedValueOnce({
        rows: [{ id: 'account-456', isActive: false }],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      updateTransaction({
        ...baseInput,
        accountId: 'account-456',
      }),
    ).rejects.toThrow();

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('rejects a transaction that does not exist in the workspace', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      updateTransaction({
        ...baseInput,
        status: 'BOOKED',
      }),
    ).rejects.toThrow();

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
  });

  it('rejects an empty update', async () => {
    await expect(updateTransaction(baseInput)).rejects.toThrow(
      'At least one field must be provided',
    );

    expect(connectMock).not.toHaveBeenCalled();
  });

  it('preserves the effective date when only the transaction date changes', async () => {
    const updated = {
      ...transaction,
      transactionDate: '2026-11-05',
    };

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [transaction] })
      .mockResolvedValueOnce({ rows: [updated] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await updateTransaction({
      ...baseInput,
      transactionDate: '2026-11-05',
    });

    expect(result.transactionDate).toBe('2026-11-05');
    expect(result.effectiveDate).toBe('2026-11-01');

    const [sql] = queryMock.mock.calls[2];

    expect(sql).toContain('transaction_date =');
    expect(sql).not.toContain('effective_date =');
  });

  it('rejects a category that does not match the updated transaction type', async () => {
    const existing = {
      ...transaction,
      categoryId: 'category-123',
    };

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [existing] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'category-123',
            type: 'EXPENSE',
            isActive: true,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      updateTransaction({
        ...baseInput,
        type: 'INCOME',
      }),
    ).rejects.toThrow();

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
  });

  it('rejects a category from another workspace', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [transaction] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      updateTransaction({
        ...baseInput,
        categoryId: 'foreign-category-123',
      }),
    ).rejects.toThrow();

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
  });

  it.each([
    ['empty transaction ID', { transactionId: '' }],
    ['empty workspace ID', { workspaceId: '' }],
    ['empty title', { title: '   ' }],
    ['invalid amount', { amount: 0 }],
    ['amount with too many decimals', { amount: 1.155 }],
    ['invalid type', { type: 'INVALID' }],
    ['invalid status', { status: 'INVALID' }],
    ['invalid transaction date', { transactionDate: '2026-02-30' }],
    ['invalid effective date', { effectiveDate: '2026-02-30' }],
  ])('rejects %s', async (_description, overrides) => {
    await expect(
      updateTransaction({
        ...baseInput,
        ...overrides,
      } as Parameters<typeof updateTransaction>[0]),
    ).rejects.toThrow();

    expect(connectMock).not.toHaveBeenCalled();
  });

  it('rolls back and rethrows database errors', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [transaction] })
      .mockRejectedValueOnce(new Error('Database update failed'))
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      updateTransaction({
        ...baseInput,
        title: 'Neue Miete',
      }),
    ).rejects.toThrow('Database update failed');

    expect(queryMock).toHaveBeenCalledWith('ROLLBACK');
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it('does not release a connection when connecting fails', async () => {
    connectMock.mockRejectedValueOnce(new Error('Connection failed'));

    await expect(
      updateTransaction({
        ...baseInput,
        status: 'BOOKED',
      }),
    ).rejects.toThrow('Connection failed');

    expect(releaseMock).not.toHaveBeenCalled();
  });
});
