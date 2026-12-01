import 'server-only';

import { db } from '@/lib/db/pool';

import type {
  Category,
  CategoryType,
  CreateCategoryInput,
  GetCategoriesInput,
  SetCategoryActiveInput,
  UpdateCategoryInput,
} from './categoryTypes';

interface CategoryRow {
  id: string;
  workspaceId: string;
  name: string;
  type: CategoryType;
  color: string | null;
  icon: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function validateWorkspaceId(workspaceId: string): void {
  if (!workspaceId?.trim()) {
    throw new Error('Invalid workspace ID');
  }
}

function validateCategoryId(categoryId: string): void {
  if (!categoryId?.trim()) {
    throw new Error('Invalid category ID');
  }
}

function validateCategoryName(name: string): void {
  if (!name?.trim()) {
    throw new Error('Invalid category name');
  }
}

function validateCategoryType(type: string): void {
  if (type !== 'INCOME' && type !== 'EXPENSE') {
    throw new Error('Invalid category type');
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';
}

function handleDatabaseError(error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new Error('Category already exists');
  }

  throw error;
}

export async function getCategories(input: GetCategoriesInput): Promise<Category[]> {
  validateWorkspaceId(input.workspaceId);

  const client = await db.connect();

  try {
    const result = await client.query<CategoryRow>(
      `SELECT
                id,
                workspace_id AS "workspaceId",
                name,
                type,
                color,
                icon,
                is_active AS "isActive",
                created_at AS "createdAt",
                updated_at AS "updatedAt"
             FROM categories
             WHERE workspace_id = $1
                ${input.includeInactive ? '' : 'AND is_active = TRUE'}
             ORDER BY type ASC, name ASC`,
      [input.workspaceId],
    );

    return result.rows;
  } finally {
    client.release();
  }
}

export async function createCategory(input: CreateCategoryInput): Promise<Category> {
  validateWorkspaceId(input.workspaceId);
  validateCategoryName(input.name);
  validateCategoryType(input.type);

  const client = await db.connect();

  try {
    const result = await client.query<CategoryRow>(
      `INSERT INTO categories (
                workspace_id,
                name,
                type,
                color,
                icon
             )
             VALUES ($1, $2, $3, $4, $5)
             RETURNING
                id,
                workspace_id AS "workspaceId",
                name,
                type,
                color,
                icon,
                is_active AS "isActive",
                created_at AS "createdAt",
                updated_at AS "updatedAt"`,
      [input.workspaceId, input.name.trim(), input.type, input.color ?? null, input.icon ?? null],
    );

    return result.rows[0];
  } catch (error) {
    handleDatabaseError(error);
  } finally {
    client.release();
  }
}

export async function updateCategory(input: UpdateCategoryInput): Promise<Category> {
  validateWorkspaceId(input.workspaceId);
  validateCategoryId(input.categoryId);
  validateCategoryName(input.name);

  const client = await db.connect();

  try {
    const result = await client.query<CategoryRow>(
      `UPDATE categories
            SET
                name = $3,
                color = CASE WHEN $4 THEN $5 ELSE color END,
                icon = CASE WHEN $6 THEN $7 ELSE icon END,
                updated_at = NOW()
            WHERE workspace_id = $1
                AND id = $2
            RETURNING
                id,
                workspace_id AS "workspaceId",
                name,
                type,
                color,
                icon,
                is_active AS "isActive",
                created_at AS "createdAt",
                updated_at AS "updatedAt"`,
      [
        input.workspaceId,
        input.categoryId,
        input.name.trim(),
        input.color !== undefined,
        input.color ?? null,
        input.icon !== undefined,
        input.icon ?? null,
      ],
    );

    if (!result.rows[0]) {
      throw new Error('Category not found');
    }

    return result.rows[0];
  } catch (error) {
    handleDatabaseError(error);
  } finally {
    client.release();
  }
}

export async function setCategoryActive(input: SetCategoryActiveInput): Promise<Category> {
  validateWorkspaceId(input.workspaceId);
  validateCategoryId(input.categoryId);

  if (typeof input.isActive !== 'boolean') {
    throw new Error('Invalid category active state');
  }

  const client = await db.connect();

  try {
    const result = await client.query<CategoryRow>(
      `UPDATE categories
             SET
                is_active = $3,
                updated_at = NOW()
             WHERE workspace_id = $1
                AND id = $2
             RETURNING
                id,
                workspace_id AS "workspaceId",
                name,
                type,
                color,
                icon,
                is_active AS "isActive",
                created_at AS "createdAt",
                updated_at AS "updatedAt"`,
      [input.workspaceId, input.categoryId, input.isActive],
    );

    if (!result.rows[0]) {
      throw new Error('Category not found');
    }

    return result.rows[0];
  } finally {
    client.release();
  }
}
