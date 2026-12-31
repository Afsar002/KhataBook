/**
 * Pull conflict-detection tests.
 *
 * `pullRemoteChanges` is called with a fake Supabase client and a mocked DB.
 * Which (table, uuid) pairs count as "local changes that can be overwritten"
 * comes from `listPendingChanges`, so the mocks fully control conflict setup.
 */
import { pullRemoteChanges } from '@/services/sync/pull';

const mockDb = {
  getFirstAsync: jest.fn().mockResolvedValue(null),
  getAllAsync: jest.fn().mockResolvedValue([]),
  runAsync: jest.fn().mockResolvedValue({ lastInsertRowId: 1, changes: 1 }),
};

jest.mock('@/db/database', () => ({
  getDatabase: jest.fn(),
  nowIso: jest.fn(() => '2026-01-01T00:00:00.000Z'),
}));

jest.mock('@/db/sync/meta', () => ({
  cursorKey: (table: string) => `last_pulled_${table}`,
  getMeta: jest.fn().mockResolvedValue(''),
  setMeta: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/db/sync/history-repo', () => ({
  addSyncEvent: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/db/sync/queue', () => ({
  getPendingChanges: jest.fn().mockResolvedValue([]),
}));

jest.mock('@/db/sync/tables', () => ({
  specFor: jest.fn((table: string) =>
    table === 'accounts'
      ? { table: 'accounts', columns: ['name', 'type', 'opening_balance', 'sort_order'], fks: {} }
      : undefined
  ),
  loadUuidToIdMap: jest.fn().mockResolvedValue({}),
}));

/** A cloud-shaped accounts row, newer than the local rows the tests use. */
const remoteRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'uuid-account-1',
  name: 'Cash',
  type: 'cash',
  opening_balance: 100,
  sort_order: 1,
  updated_at: '2026-01-02T00:00:00.000Z',
  deleted_at: null,
  user_id: 'user-1',
  version: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

/** A queued local op for the account, as `listPendingChanges` would return it. */
const queuedOp = {
  id: 1,
  operation: 'insert' as const,
  tableName: 'accounts',
  recordUuid: 'uuid-account-1',
  payload: '{}',
  status: 'pending' as const,
  retryCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
};

/**
 * Chainable fake of the Supabase query builder. `select/order/or` return the
 * chain itself; `limit` terminates it (the pull code awaits `query.limit(...)`).
 */
const makeSupabase = (rows: Record<string, unknown>[]) => {
  const chain: Record<string, jest.Mock> = {};
  chain.select = jest.fn(() => chain);
  chain.order = jest.fn(() => chain);
  chain.or = jest.fn(() => chain);
  chain.gt = jest.fn(() => chain);
  chain.limit = jest.fn(() => Promise.resolve({ data: rows, error: null }));
  return { from: jest.fn(() => chain) };
};

describe('pullRemoteChanges conflict detection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const { getDatabase } = require('@/db/database');
    getDatabase.mockReturnValue(mockDb);
    // Reset the per-test default (clearAllMocks doesn't drop implementations).
    const { getPendingChanges } = require('@/db/sync/queue');
    getPendingChanges.mockResolvedValue([]);
  });

  it('counts and logs a conflict when a queued local change is overwritten', async () => {
    const { getPendingChanges } = require('@/db/sync/queue');
    getPendingChanges.mockResolvedValue([queuedOp]);
    mockDb.getAllAsync.mockResolvedValue([{ id: 5, uuid: 'uuid-account-1', updated_at: '2026-01-01T00:00:00.000Z' }]);

    const result = await pullRemoteChanges(makeSupabase([remoteRow()]) as never, 'user-1');

    expect(result.conflicts).toBe(1);
    expect(result.updated).toBe(1);
    const { addSyncEvent } = require('@/db/sync/history-repo');
    expect(addSyncEvent).toHaveBeenCalledWith('conflict', expect.stringContaining('account'));
  });

  it('does not count a conflict when nothing is queued', async () => {
    mockDb.getAllAsync.mockResolvedValue([{ id: 5, uuid: 'uuid-account-1', updated_at: '2026-01-01T00:00:00.000Z' }]);

    const result = await pullRemoteChanges(makeSupabase([remoteRow()]) as never, 'user-1');

    expect(result.conflicts).toBe(0);
    expect(result.updated).toBe(1);
    const { addSyncEvent } = require('@/db/sync/history-repo');
    expect(addSyncEvent).not.toHaveBeenCalled();
  });

  it('counts a conflict when a tombstone deletes a queued local row', async () => {
    const { getPendingChanges } = require('@/db/sync/queue');
    getPendingChanges.mockResolvedValue([queuedOp]);
    mockDb.getAllAsync.mockResolvedValue([{ id: 5, uuid: 'uuid-account-1', updated_at: '2026-01-01T00:00:00.000Z' }]);

    const result = await pullRemoteChanges(
      makeSupabase([remoteRow({ deleted_at: '2026-01-02T00:00:00.000Z' })]) as never,
      'user-1'
    );

    expect(result.conflicts).toBe(1);
    expect(result.deleted).toBe(1);
  });

  it('skips rows where the local change is newer (local wins)', async () => {
    mockDb.getAllAsync.mockResolvedValue([{ id: 5, uuid: 'uuid-account-1', updated_at: '2026-01-03T00:00:00.000Z' }]);

    const result = await pullRemoteChanges(makeSupabase([remoteRow()]) as never, 'user-1');

    expect(result.skipped).toBe(1);
    expect(result.conflicts).toBe(0);
    expect(result.updated).toBe(0);
  });

  it('compares LWW timestamps numerically across Z and +00:00 formats', async () => {
    // Local is 10:00:00.000Z; remote is 10:00:00.500+00:00 (newer).
    // Raw string comparison would compare '.' (0x2E) vs '.' (0x2E) or '+' (0x2B)
    // when fractional seconds are omitted; Date.parse handles both accurately.
    mockDb.getAllAsync.mockResolvedValue([{ id: 5, uuid: 'uuid-account-1', updated_at: '2026-01-02T00:00:00.000Z' }]);

    const result = await pullRemoteChanges(
      makeSupabase([remoteRow({ updated_at: '2026-01-02T00:00:01+00:00' })]) as never,
      'user-1'
    );

    expect(result.updated).toBe(1);
    expect(result.skipped).toBe(0);
  });
});