/**
 * Tests for in-memory reference-data caching and immediate invalidation on
 * local writes, Supabase sync pulls, and backup restores.
 */
import { addAccount, deleteAccount, listAccounts, renameAccount } from '@/db/account-repo';
import { invalidateAllCaches, invalidateTableCache } from '@/db/cache';
import { addCategory, deleteCategory, listCategories, updateCategory } from '@/db/category-repo';
import {
  addRecurringTemplate,
  deleteRecurringTemplate,
  listRecurringTemplates,
  updateRecurringTemplate,
} from '@/db/recurring-repo';
import { getSetting, setSetting } from '@/db/settings';

const mockDb = {
  getFirstAsync: jest.fn(),
  getAllAsync: jest.fn(),
  runAsync: jest.fn(),
  withTransactionAsync: jest.fn(async (fn: () => Promise<void>) => fn()),
};

jest.mock('@/db/database', () => ({
  getDatabase: () => mockDb,
  nowIso: () => '2026-12-31T00:00:00.000Z',
}));

jest.mock('@/db/sync/queue', () => ({
  enqueueChange: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/services/sync/events', () => ({
  emitRecurringChanged: jest.fn(),
}));

jest.mock('@/services/supabase/auth', () => ({
  getCurrentUserId: jest.fn().mockReturnValue('user-1'),
}));

describe('In-memory reference data cache & invalidation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateAllCaches();
    mockDb.runAsync.mockResolvedValue({ lastInsertRowId: 1, changes: 1 });
  });

  it('caches getSetting and invalidates on setSetting and sync pull', async () => {
    mockDb.getFirstAsync.mockResolvedValueOnce({ value: 'Shop A' });

    expect(await getSetting('shop_name')).toBe('Shop A');
    expect(await getSetting('shop_name')).toBe('Shop A');
    expect(mockDb.getFirstAsync).toHaveBeenCalledTimes(1);

    mockDb.getFirstAsync.mockResolvedValueOnce({ id: 1, uuid: 'u1' });
    await setSetting('shop_name', 'Shop B');
    expect(await getSetting('shop_name')).toBe('Shop B');
    expect(mockDb.getFirstAsync).toHaveBeenCalledTimes(2); // only the setSetting lookup

    invalidateTableCache('settings');
    mockDb.getFirstAsync.mockResolvedValueOnce({ value: 'Shop C' });
    expect(await getSetting('shop_name')).toBe('Shop C');
    expect(mockDb.getFirstAsync).toHaveBeenCalledTimes(3);
  });

  it('caches listCategories (filtering by type in memory) and invalidates on CRUD + sync', async () => {
    mockDb.getAllAsync.mockResolvedValueOnce([
      { id: 1, name: 'Sales', type: 'income', icon: 'tag', sortOrder: 1 },
      { id: 2, name: 'Rent', type: 'expense', icon: 'home', sortOrder: 1 },
    ]);

    expect(await listCategories('income')).toHaveLength(1);
    expect(await listCategories('expense')).toHaveLength(1);
    expect(await listCategories()).toHaveLength(2);
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(1);

    mockDb.getFirstAsync.mockResolvedValue({ next: 2, uuid: 'cat-uuid' });
    await addCategory({ name: 'Bonus', type: 'income', icon: 'star' });
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listCategories();
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(2);

    await updateCategory(1, { name: 'Sales 2', icon: 'tag' });
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listCategories();
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(3);

    await deleteCategory(1);
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listCategories();
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(4);

    invalidateTableCache('categories');
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listCategories();
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(5);
  });

  it('caches listAccounts and invalidates on CRUD + sync', async () => {
    mockDb.getAllAsync.mockResolvedValueOnce([
      { id: 1, name: 'Cash', type: 'cash', openingBalance: 0, sortOrder: 1 },
    ]);

    expect(await listAccounts()).toHaveLength(1);
    expect(await listAccounts()).toHaveLength(1);
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(1);

    mockDb.getFirstAsync.mockResolvedValue({ next: 2, uuid: 'acc-uuid', count: 0 });
    await addAccount({ name: 'Bank', type: 'bank' });
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listAccounts();
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(2);

    await renameAccount(1, 'Main Cash');
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listAccounts();
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(3);

    await deleteAccount(1);
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listAccounts();
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(4);

    invalidateTableCache('accounts');
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listAccounts();
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(5);
  });

  it('caches listRecurringTemplates and invalidates on create/update/delete', async () => {
    mockDb.getAllAsync.mockResolvedValueOnce([
      {
        id: 1,
        uuid: 'rec-1',
        user_id: 'user-1',
        template_type: 'transaction',
        type: 'expense',
        amount: 500,
        account_id: 1,
        category_id: 2,
        note: 'Rent',
        party_id: null,
        direction: null,
        frequency: 'monthly',
        day_of_week: null,
        day_of_month: 1,
        start_date: '2026-01-01',
        end_date: null,
        last_generated_date: null,
        is_active: 1,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ]);

    expect(await listRecurringTemplates(true)).toHaveLength(1);
    expect(await listRecurringTemplates(true)).toHaveLength(1);
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(1);

    await addRecurringTemplate({
      templateType: 'transaction',
      type: 'expense',
      amount: 100,
      accountId: 1,
      categoryId: 2,
      note: 'Tea',
      frequency: 'daily',
      startDate: '2026-12-01',
    });
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listRecurringTemplates(true);
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(2);

    await updateRecurringTemplate(1, { note: 'Shop Rent' });
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listRecurringTemplates(true);
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(3);

    await deleteRecurringTemplate(1);
    mockDb.getAllAsync.mockResolvedValueOnce([]);
    await listRecurringTemplates(true);
    expect(mockDb.getAllAsync).toHaveBeenCalledTimes(4);
  });
});
