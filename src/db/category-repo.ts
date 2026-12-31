/** Category queries and CRUD (add / rename / delete). */
import { getCachedCategories, invalidateCategoriesCache, setCachedCategories } from '@/db/cache';
import { getDatabase, nowIso } from '@/db/database';
import { enqueueChange } from '@/db/sync/queue';
import { getCurrentUserId } from '@/services/supabase/auth';
import type { Category, TransactionType } from '@/types';
import { uuid } from '@/utils/uuid';

export interface NewCategory {
  name: string;
  type: TransactionType;
  icon: string;
}

export async function listCategories(type?: TransactionType): Promise<Category[]> {
  const cached = getCachedCategories();
  if (cached) {
    return type ? cached.filter((c) => c.type === type) : cached;
  }
  const db = getDatabase();
  const all = await db.getAllAsync<Category>(
    'SELECT id, name, type, icon, sort_order AS sortOrder FROM categories ORDER BY type, sort_order, id'
  );
  setCachedCategories(all);
  return type ? all.filter((c) => c.type === type) : all;
}

/** All categories (income + expense), for the management screen. */
export async function listAllCategories(): Promise<Category[]> {
  return listCategories();
}

export async function addCategory(input: NewCategory): Promise<number> {
  const db = getDatabase();
  const name = input.name.trim();
  const recordUuid = uuid();
  const now = nowIso();
  const userId = getCurrentUserId();
  let categoryId = 0;
  // Insert + queue atomically so a crash never leaves an unqueued category
  // (which would silently never sync) or a queued op for a missing row.
  await db.withTransactionAsync(async () => {
    const orderRow = await db.getFirstAsync<{ next: number }>(
      'SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM categories WHERE type = ?',
      input.type
    );
    const result = await db.runAsync(
      'INSERT INTO categories (uuid, user_id, updated_at, name, type, icon, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      recordUuid,
      userId,
      now,
      name,
      input.type,
      input.icon,
      orderRow?.next ?? 0
    );
    categoryId = result.lastInsertRowId;
    await enqueueChange(db, 'categories', recordUuid, 'insert', { name, type: input.type, icon: input.icon });
  });
  invalidateCategoriesCache();
  return categoryId;
}

export async function updateCategory(
  id: number,
  input: { name: string; icon: string }
): Promise<void> {
  const db = getDatabase();
  const name = input.name.trim();
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ uuid: string }>(
      'SELECT uuid FROM categories WHERE id = ?',
      id
    );
    await db.runAsync(
      'UPDATE categories SET name = ?, icon = ?, updated_at = ? WHERE id = ?',
      name,
      input.icon,
      nowIso(),
      id
    );
    if (row?.uuid) {
      await enqueueChange(db, 'categories', row.uuid, 'update', { name, icon: input.icon });
    }
  });
  invalidateCategoriesCache();
}

/**
 * Deletes a category. Transactions that used it keep their entries (their
 * `category_id` is nulled by the `ON DELETE SET NULL` foreign key).
 */
export async function deleteCategory(id: number): Promise<void> {
  const db = getDatabase();
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ uuid: string }>(
      'SELECT uuid FROM categories WHERE id = ?',
      id
    );
    await db.runAsync('DELETE FROM categories WHERE id = ?', id);
    if (row?.uuid) {
      await enqueueChange(db, 'categories', row.uuid, 'delete');
    }
  });
  invalidateCategoriesCache();
}
