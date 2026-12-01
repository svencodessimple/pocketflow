import { beforeEach, describe, expect, it, vi } from 'vitest';

const { connectMock } = vi.hoisted(() => ({
  connectMock: vi.fn(),
}));

vi.mock('@/lib/db/pool', () => ({
  db: {
    connect: connectMock,
  },
}));

import {
  createCategory,
  getCategories,
  setCategoryActive,
  updateCategory,
} from './categoryService';

describe('categoryService', () => {
  const queryMock = vi.fn();
  const releaseMock = vi.fn();

  const baseCategory = {
    id: 'category-123',
    workspaceId: 'workspace-123',
    name: 'Lebensmittel',
    type: 'EXPENSE',
    color: '#ff0000',
    icon: 'shopping-cart',
    isActive: true,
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

  describe('getCategories', () => {
    it('returns active categories by default', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [baseCategory],
      });

      const result = await getCategories({
        workspaceId: 'workspace-123',
      });

      expect(result).toEqual([baseCategory]);
      expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('is_active = TRUE'), [
        'workspace-123',
      ]);
      expect(releaseMock).toHaveBeenCalledOnce();
    });

    it('includes inactive categories when requested', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [baseCategory, { ...baseCategory, isActive: false }],
      });

      const result = await getCategories({
        workspaceId: 'workspace-123',
        includeInactive: true,
      });

      expect(result).toHaveLength(2);
      expect(queryMock).not.toHaveBeenCalledWith(
        expect.stringContaining('is_active = TRUE'),
        expect.anything(),
      );
    });

    it('rejects an empty workspace ID', async () => {
      await expect(getCategories({ workspaceId: '' })).rejects.toThrow('Invalid workspace ID');

      expect(connectMock).not.toHaveBeenCalled();
    });
  });

  describe('createCategory', () => {
    it('creates a category', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [baseCategory],
      });

      const result = await createCategory({
        workspaceId: 'workspace-123',
        name: 'Lebensmittel',
        type: 'EXPENSE',
        color: '#ff0000',
        icon: 'shopping-cart',
      });

      expect(result).toEqual(baseCategory);
      expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO categories'), [
        'workspace-123',
        'Lebensmittel',
        'EXPENSE',
        '#ff0000',
        'shopping-cart',
      ]);
      expect(releaseMock).toHaveBeenCalledOnce();
    });

    it('allows optional color and icon', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [{ ...baseCategory, color: null, icon: null }],
      });

      await createCategory({
        workspaceId: 'workspace-123',
        name: 'Gehalt',
        type: 'INCOME',
      });

      expect(queryMock).toHaveBeenCalledWith(expect.any(String), [
        'workspace-123',
        'Gehalt',
        'INCOME',
        null,
        null,
      ]);
    });

    it.each([
      ['empty workspace ID', { workspaceId: '' }],
      ['empty name', { name: '' }],
      ['whitespace-only name', { name: '   ' }],
      ['invalid type', { type: 'TRANSFER' }],
    ])('rejects %s', async (_description, overrides) => {
      await expect(
        createCategory({
          workspaceId: 'workspace-123',
          name: 'Lebensmittel',
          type: 'EXPENSE',
          ...overrides,
        } as never),
      ).rejects.toThrow();

      expect(connectMock).not.toHaveBeenCalled();
    });

    it('rejects duplicate category names', async () => {
      queryMock.mockRejectedValueOnce({
        code: '23505',
      });

      await expect(
        createCategory({
          workspaceId: 'workspace-123',
          name: 'Lebensmittel',
          type: 'EXPENSE',
        }),
      ).rejects.toThrow('Category already exists');

      expect(releaseMock).toHaveBeenCalledOnce();
    });
  });

  describe('updateCategory', () => {
    it('updates category name, color and icon', async () => {
      const updatedCategory = {
        ...baseCategory,
        name: 'Einkäufe',
        color: '#00ff00',
        icon: 'basket',
      };

      queryMock.mockResolvedValueOnce({
        rows: [updatedCategory],
      });

      const result = await updateCategory({
        workspaceId: 'workspace-123',
        categoryId: 'category-123',
        name: 'Einkäufe',
        color: '#00ff00',
        icon: 'basket',
      });

      expect(result).toEqual(updatedCategory);
      expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('UPDATE categories'), [
        'workspace-123',
        'category-123',
        'Einkäufe',
        true,
        '#00ff00',
        true,
        'basket',
      ]);
    });

    it('preserves color and icon when they are not provided', async () => {
      const updatedCategory = {
        ...baseCategory,
        name: 'Einkäufe',
      };

      queryMock.mockResolvedValueOnce({
        rows: [updatedCategory],
      });

      await updateCategory({
        workspaceId: 'workspace-123',
        categoryId: 'category-123',
        name: 'Einkäufe',
      });

      expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('UPDATE categories'), [
        'workspace-123',
        'category-123',
        'Einkäufe',
        false,
        null,
        false,
        null,
      ]);
    });

    it('allows explicitly clearing color and icon', async () => {
      const updatedCategory = {
        ...baseCategory,
        name: 'Einkäufe',
        color: null,
        icon: null,
      };

      queryMock.mockResolvedValueOnce({
        rows: [updatedCategory],
      });

      await updateCategory({
        workspaceId: 'workspace-123',
        categoryId: 'category-123',
        name: 'Einkäufe',
        color: null,
        icon: null,
      });

      expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('UPDATE categories'), [
        'workspace-123',
        'category-123',
        'Einkäufe',
        true,
        null,
        true,
        null,
      ]);
    });

    it('does not allow changing the category type', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [baseCategory],
      });

      await updateCategory({
        workspaceId: 'workspace-123',
        categoryId: 'category-123',
        name: 'Einkäufe',
      });

      expect(queryMock).not.toHaveBeenCalledWith(
        expect.stringContaining('type ='),
        expect.anything(),
      );
    });

    it('rejects categories that do not exist in the workspace', async () => {
      queryMock.mockResolvedValueOnce({ rows: [] });

      await expect(
        updateCategory({
          workspaceId: 'workspace-123',
          categoryId: 'missing-category',
          name: 'Einkäufe',
        }),
      ).rejects.toThrow('Category not found');
    });

    it('rejects an empty name', async () => {
      await expect(
        updateCategory({
          workspaceId: 'workspace-123',
          categoryId: 'category-123',
          name: '   ',
        }),
      ).rejects.toThrow('Invalid category name');

      expect(connectMock).not.toHaveBeenCalled();
    });
  });

  describe('setCategoryActive', () => {
    it.each([true, false])('sets category active state to %s', async (isActive) => {
      const updatedCategory = {
        ...baseCategory,
        isActive,
      };

      queryMock.mockResolvedValueOnce({
        rows: [updatedCategory],
      });

      const result = await setCategoryActive({
        workspaceId: 'workspace-123',
        categoryId: 'category-123',
        isActive,
      });

      expect(result).toEqual(updatedCategory);
      expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('UPDATE categories'), [
        'workspace-123',
        'category-123',
        isActive,
      ]);
    });

    it('rejects categories that do not exist in the workspace', async () => {
      queryMock.mockResolvedValueOnce({ rows: [] });

      await expect(
        setCategoryActive({
          workspaceId: 'workspace-123',
          categoryId: 'missing-category',
          isActive: false,
        }),
      ).rejects.toThrow('Category not found');
    });
  });

  describe('database errors', () => {
    it('releases the connection when a query fails', async () => {
      queryMock.mockRejectedValueOnce(new Error('Database query failed'));

      await expect(getCategories({ workspaceId: 'workspace-123' })).rejects.toThrow(
        'Database query failed',
      );

      expect(releaseMock).toHaveBeenCalledOnce();
    });

    it('does not release a connection when connecting fails', async () => {
      connectMock.mockRejectedValueOnce(new Error('Connection failed'));

      await expect(getCategories({ workspaceId: 'workspace-123' })).rejects.toThrow(
        'Connection failed',
      );

      expect(releaseMock).not.toHaveBeenCalled();
    });
  });
});
