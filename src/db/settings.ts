/** Key/value app settings stored in SQLite. */
import { getCachedSetting, invalidateSetting, setCachedSetting } from '@/db/cache';
import { getDatabase, nowIso } from '@/db/database';
import { enqueueChange } from '@/db/sync/queue';
import { getCurrentUserId } from '@/services/supabase/auth';
import { uuid } from '@/utils/uuid';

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
      // Insert new setting with generated uuid
      const recordUuid = uuid();
      await db.runAsync(
        'INSERT INTO settings (uuid, user_id, updated_at, key, value) VALUES (?, ?, ?, ?, ?)',
        recordUuid,
        getCurrentUserId(),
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
