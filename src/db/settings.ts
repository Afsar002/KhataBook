/** Key/value app settings stored in SQLite. */
import { getCachedSetting, invalidateSetting, setCachedSetting } from '@/db/cache';
import { getDatabase, nowIso } from '@/db/database';
import { enqueueChange } from '@/db/sync/queue';
import { getCurrentUserId } from '@/services/supabase/auth';
import { uuid } from '@/utils/uuid';

/** Sentinel owner used for settings created while signed out / offline. */
export const LOCAL_SETTINGS_USER_ID = '__local__';

export async function getSetting(key: string): Promise<string | null> {
  const cached = getCachedSetting(key);
  if (cached !== undefined) {
    return cached;
  }
  const db = getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    key
  );
  const value = row?.value ?? null;
  setCachedSetting(key, value);
  return value;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = getDatabase();
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ uuid: string | null; id: number }>(
      'SELECT id, uuid FROM settings WHERE key = ?',
      key
    );
    if (existing) {
      // Update by primary key (id) since key is unique
      await db.runAsync(
        'UPDATE settings SET value = ?, updated_at = ? WHERE id = ?',
        value,
        now,
        existing.id
      );
      await enqueueChange(db, 'settings', existing.uuid ?? uuid(), 'update', { value });
    } else {
      // Insert new setting with generated uuid (sentinel owner when offline)
      const recordUuid = uuid();
      await db.runAsync(
        'INSERT INTO settings (uuid, user_id, updated_at, key, value) VALUES (?, ?, ?, ?, ?)',
        recordUuid,
        getCurrentUserId() ?? LOCAL_SETTINGS_USER_ID,
        now,
        key,
        value
      );
      await enqueueChange(db, 'settings', recordUuid, 'insert', { value });
    }
  });
  invalidateSetting(key);
  setCachedSetting(key, value);
}

/**
 * Claims offline `'__local__'` settings for `userId` on sign-in, keeping the
 * newer row if `(userId, key)` already exists so `UNIQUE (user_id, key)` never fails.
 */
export async function claimLocalSettings(userId: string): Promise<void> {
  const db = getDatabase();
  await db.withTransactionAsync(async () => {
    const localRows = await db.getAllAsync<{
      id: number;
      uuid: string;
      key: string;
      updated_at: string;
    }>('SELECT id, uuid, key, updated_at FROM settings WHERE user_id = ?', LOCAL_SETTINGS_USER_ID);

    for (const local of localRows) {
      const existing = await db.getFirstAsync<{ id: number; updated_at: string }>(
        'SELECT id, updated_at FROM settings WHERE user_id = ? AND key = ?',
        userId,
        local.key
      );
      if (!existing) {
        await db.runAsync('UPDATE settings SET user_id = ? WHERE id = ?', userId, local.id);
      } else {
        const localMs = Date.parse(local.updated_at);
        const existingMs = Date.parse(existing.updated_at);
        const localNewer =
          Number.isFinite(localMs) && Number.isFinite(existingMs)
            ? localMs > existingMs
            : local.updated_at > existing.updated_at;
        if (localNewer) {
          await db.runAsync('DELETE FROM settings WHERE id = ?', existing.id);
          await db.runAsync('UPDATE settings SET user_id = ? WHERE id = ?', userId, local.id);
        } else {
          await db.runAsync('DELETE FROM settings WHERE id = ?', local.id);
        }
      }
    }
  });
}
