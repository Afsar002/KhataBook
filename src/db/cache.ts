/**
 * Lightweight in-memory cache for rarely-changing reference data
 * (business settings, categories, static account metadata, recurring templates).
 *
 * Live transaction totals and account/party balances are NEVER cached here.
 * Every local write, backup restore, and Supabase sync pull invalidates the
 * affected cache immediately.
 */
import type { Account, Category, RecurringTemplate } from '@/types';

const settingsCache = new Map<string, string | null>();
let categoriesCache: Category[] | null = null;
let accountsCache: Account[] | null = null;
const recurringCache = new Map<boolean, RecurringTemplate[]>();

// ---- Settings ----
export function getCachedSetting(key: string): string | null | undefined {
  return settingsCache.has(key) ? settingsCache.get(key) : undefined;
}

export function setCachedSetting(key: string, value: string | null): void {
  settingsCache.set(key, value);
}

export function invalidateSetting(key: string): void {
  settingsCache.delete(key);
}

export function invalidateSettingsCache(): void {
  settingsCache.clear();
}

// ---- Categories ----
export function getCachedCategories(): Category[] | null {
  return categoriesCache ? [...categoriesCache] : null;
}

export function setCachedCategories(rows: Category[]): void {
  categoriesCache = [...rows];
}

export function invalidateCategoriesCache(): void {
  categoriesCache = null;
}

// ---- Accounts (static metadata only, never balances) ----
export function getCachedAccounts(): Account[] | null {
  return accountsCache ? [...accountsCache] : null;
}

export function setCachedAccounts(rows: Account[]): void {
  accountsCache = [...rows];
}

export function invalidateAccountsCache(): void {
  accountsCache = null;
}

// ---- Recurring Templates ----
export function getCachedRecurringTemplates(activeOnly: boolean): RecurringTemplate[] | null {
  const hit = recurringCache.get(activeOnly);
  return hit ? [...hit] : null;
}

export function setCachedRecurringTemplates(activeOnly: boolean, rows: RecurringTemplate[]): void {
  recurringCache.set(activeOnly, [...rows]);
}

export function invalidateRecurringCache(): void {
  recurringCache.clear();
}

// ---- Sync & Restore Invalidation ----
export function invalidateTableCache(table: string): void {
  switch (table) {
    case 'settings':
      invalidateSettingsCache();
      break;
    case 'categories':
      invalidateCategoriesCache();
      break;
    case 'accounts':
      invalidateAccountsCache();
      break;
  }
}

export function invalidateAllCaches(): void {
  invalidateSettingsCache();
  invalidateCategoriesCache();
  invalidateAccountsCache();
  invalidateRecurringCache();
}
