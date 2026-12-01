export type CategoryType = 'INCOME' | 'EXPENSE';

export interface Category {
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

export interface CreateCategoryInput {
  workspaceId: string;
  name: string;
  type: CategoryType;
  color?: string | null;
  icon?: string | null;
}

export interface UpdateCategoryInput {
  workspaceId: string;
  categoryId: string;
  name: string;
  color?: string | null;
  icon?: string | null;
}

export interface GetCategoriesInput {
  workspaceId: string;
  includeInactive?: boolean;
}

export interface SetCategoryActiveInput {
  workspaceId: string;
  categoryId: string;
  isActive: boolean;
}
