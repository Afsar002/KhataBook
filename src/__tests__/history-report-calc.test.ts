/**
 * Verification tests for HistoryReportScreen calculations, newest-first sorting,
 * compact range formatting, and PDF/Excel export compatibility.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync } from 'node:sqlite';

import * as XLSX from 'xlsx';

import { currentMonthRange, formatCompactDateRange } from '@/components/date-range-picker';
import {
  getOpeningBalanceBefore,
  listDaySummaries,
  listLedgerRange,
  runningCashInHand,
} from '@/db/transaction-repo';
import type { LedgerRow } from '@/types';
import { saveWorkbook, transactionsToExcel } from '@/utils/excel';
import { buildTransactionsPdf } from '@/utils/pdf';
import { computeHistoryReport } from '@/utils/report-ledger';

jest.mock('@/db/database', () => ({
  getDatabase: jest.fn(),
  nowIso: jest.fn(() => '2026-12-31T00:00:00.000Z'),
}));

jest.mock('@/db/sync/queue', () => ({
  enqueueChange: jest.fn(),
}));

jest.mock('@/services/supabase/auth', () => ({
  getCurrentUserId: jest.fn().mockReturnValue('user-id'),
}));

function adapter(db: DatabaseSync): SQLiteDatabase {
  return {
    getAllAsync: async (sql: string, ...params: (string | number)[]) =>
      db.prepare(sql).all(...params),
    getFirstAsync: async (sql: string, ...params: (string | number)[]) =>
      db.prepare(sql).get(...params),
  } as unknown as SQLiteDatabase;
}

function createFullLedgerDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      opening_balance REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'tag'
    );
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      account_id INTEGER NOT NULL,
      category_id INTEGER,
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      time TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'normal',
      attachments TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE TABLE transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_account_id INTEGER NOT NULL,
      to_account_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      time TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    INSERT INTO accounts (id, name, type) VALUES (1, 'Cash', 'cash'), (2, 'Bank', 'bank');
    INSERT INTO categories (id, name, type) VALUES (1, 'Sales', 'income'), (2, 'Supplies', 'expense');
  `);
  return db;
}

function makeRow(overrides: Partial<LedgerRow> & Pick<LedgerRow, 'id' | 'kind' | 'amount' | 'date'>): LedgerRow {
  return {
    note: '',
    time: '10:00',
    createdAt: `${overrides.date}T10:00:00.000Z`,
    accountId: 1,
    accountName: 'Cash',
    categoryId: 1,
    categoryName: 'Sales',
    categoryIcon: 'tag',
    fromAccountId: null,
    fromAccountName: null,
    toAccountId: null,
    toAccountName: null,
    entryKind: 'normal',
    ...overrides,
  };
}

describe('DateRangePicker formatting', () => {
  it('formats single-day, same-year, cross-year, and cleared ranges compactly', () => {
    expect(formatCompactDateRange('2026-12-15', '2026-12-15')).toBe('15 Dec 2026');
    expect(formatCompactDateRange('2026-12-01', '2026-12-31')).toBe('1 Dec – 31 Dec 2026');
    expect(formatCompactDateRange('2025-12-20', '2026-01-05')).toBe('20 Dec 2025 – 5 Jan 2026');
    expect(formatCompactDateRange(undefined, undefined)).toBe('All time');
  });

  it('computes currentMonthRange using local calendar dates without UTC shift', () => {
    const localLateNight = new Date(2026, 11, 1, 0, 15, 0); // Dec 1, 2026 00:15 local
    expect(currentMonthRange(localLateNight)).toEqual({
      from: '2026-12-01',
      to: '2026-12-01',
    });
  });
});

describe('History report 4 verification scenarios', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('1. Single-day range (start === end) with SQLite filtering and carry-forward', async () => {
    const db = createFullLedgerDb();
    db.exec(`
      INSERT INTO transactions (type, amount, account_id, category_id, note, date, created_at) VALUES
        ('income', 1000, 1, 1, 'Prior day', '2026-12-14', '2026-12-14T09:00:00.000Z'),
        ('income', 500, 1, 1, 'Morning sale', '2026-12-15', '2026-12-15T09:00:00.000Z'),
        ('expense', 200, 1, 2, 'Tea & snacks', '2026-12-15', '2026-12-15T14:00:00.000Z'),
        ('income', 999, 1, 1, 'Next day', '2026-12-16', '2026-12-16T09:00:00.000Z');
    `);
    const { getDatabase } = require('@/db/database');
    getDatabase.mockReturnValue(adapter(db));

    const open = await getOpeningBalanceBefore('2026-12-15');
    const entries = await listLedgerRange('2026-12-15', '2026-12-15');
    const report = computeHistoryReport(entries, open);

    expect(open).toBe(1000);
    expect(report.entryCount).toBe(2);
    expect(report.totalIncome).toBe(500);
    expect(report.totalExpense).toBe(200);
    expect(report.net).toBe(300);
    expect(report.closingBalance).toBe(1300);
    // Newest-first display: expense (14:00) on top, income (09:00) below
    expect(report.rows.map((r) => r.note)).toEqual(['Tea & snacks', 'Morning sale']);
    // Running balance computed chronologically: 1000 + 500 = 1500, then 1500 - 200 = 1300
    expect(report.rows.map((r) => r.runningBalance)).toEqual([1300, 1500]);
  });

  it('2. Multi-day range with older entries before start date confirms carry-forward & daily consistency', async () => {
    const db = createFullLedgerDb();
    db.exec(`
      INSERT INTO transactions (type, amount, account_id, category_id, note, date, created_at) VALUES
        ('income', 2000, 1, 1, 'Old 1', '2026-11-28', '2026-11-28T10:00:00.000Z'),
        ('expense', 500, 1, 2, 'Old 2', '2026-11-30', '2026-11-30T18:00:00.000Z'),
        ('income', 300, 1, 1, 'Dec 10 in', '2026-12-10', '2026-12-10T10:00:00.000Z'),
        ('expense', 100, 1, 2, 'Dec 12 out', '2026-12-12', '2026-12-12T12:00:00.000Z');
    `);
    const { getDatabase } = require('@/db/database');
    getDatabase.mockReturnValue(adapter(db));

    const open = await getOpeningBalanceBefore('2026-12-01');
    const entries = await listLedgerRange('2026-12-01', '2026-12-31');
    const report = computeHistoryReport(entries, open);
    const days = runningCashInHand(await listDaySummaries('2026-12-01', '2026-12-31'));

    expect(open).toBe(1500);
    expect(report.closingBalance).toBe(1700);
    expect(days.map((d) => d.date)).toEqual(['2026-12-12', '2026-12-10']);
    expect(days[0].cashInHand).toBe(1700);
    expect(days[1].cashInHand).toBe(1800);
    // Newest date section first
    expect(report.groups.map((g) => g.date)).toEqual(['2026-12-12', '2026-12-10']);
  });

  it('3. Multiple entries on the same date: createdAt & id tie-break ordering + chronological running balance', () => {
    const entries: LedgerRow[] = [
      // Deliberately out of order
      makeRow({ id: 3, kind: 'expense', amount: 50, date: '2026-12-20', createdAt: '2026-12-20T15:00:00Z', note: 'Third' }),
      makeRow({ id: 1, kind: 'income', amount: 400, date: '2026-12-20', createdAt: '2026-12-20T09:00:00Z', note: 'First' }),
      makeRow({ id: 2, kind: 'expense', amount: 150, date: '2026-12-20', createdAt: '2026-12-20T09:00:00Z', note: 'Second (same ts, higher id)' }),
    ];

    const report = computeHistoryReport(entries, 1000);

    // Chronological order: id 1 (+400 -> 1400), id 2 (-150 -> 1250), id 3 (-50 -> 1200)
    // Display order (newest-first): id 3, id 2, id 1
    expect(report.rows.map((r) => r.id)).toEqual([3, 2, 1]);
    expect(report.rows.map((r) => r.runningBalance)).toEqual([1200, 1250, 1400]);
    expect(report.totalIncome).toBe(400);
    expect(report.totalExpense).toBe(200);
    expect(report.closingBalance).toBe(1200);
    expect(report.groups).toHaveLength(1);
    expect(report.groups[0].data.map((r) => r.id)).toEqual([3, 2, 1]);
  });

  it('4. Empty date range produces clean empty state with no NaN or undefined totals', () => {
    const report = computeHistoryReport([], 500);

    expect(report.openingBalance).toBe(500);
    expect(report.totalIncome).toBe(0);
    expect(report.totalExpense).toBe(0);
    expect(report.net).toBe(0);
    expect(report.closingBalance).toBe(500);
    expect(report.entryCount).toBe(0);
    expect(report.rows).toEqual([]);
    expect(report.groups).toEqual([]);
    expect(Number.isNaN(report.closingBalance)).toBe(false);
  });

  it('keeps PDF and Excel exports working with bounded and cleared ("All time") date bounds', async () => {
    const entries: LedgerRow[] = [
      makeRow({ id: 2, kind: 'expense', amount: 100, date: '2026-12-20', createdAt: '2026-12-20T12:00:00Z', note: 'Out' }),
      makeRow({ id: 1, kind: 'income', amount: 500, date: '2026-12-19', createdAt: '2026-12-19T10:00:00Z', note: 'In' }),
    ];

    const boundedPdf = await buildTransactionsPdf({
      dateFrom: '2026-12-19',
      dateTo: '2026-12-20',
      entries,
      openingBalance: 200,
    });
    const allTimePdf = await buildTransactionsPdf({
      dateFrom: '',
      dateTo: '',
      entries,
      openingBalance: 0,
    });
    const wb = transactionsToExcel(entries, 200);

    expect(boundedPdf.byteLength).toBeGreaterThan(0);
    expect(allTimePdf.byteLength).toBeGreaterThan(0);
    expect(wb.SheetNames).toEqual(['Summary', 'Transactions']);
  });

  it('5. Opening entry inside range updates balance without inflating totalIncome', () => {
    const entries: LedgerRow[] = [
      makeRow({ id: 1, kind: 'income', amount: 1000, date: '2026-12-01', entryKind: 'opening', note: 'Opening Balance' }),
      makeRow({ id: 2, kind: 'income', amount: 500, date: '2026-12-02', entryKind: 'normal', note: 'Sale' }),
      makeRow({ id: 3, kind: 'expense', amount: 150, date: '2026-12-03', entryKind: 'normal', note: 'Tea' }),
    ];
    const report = computeHistoryReport(entries, 0);
    expect(report.totalIncome).toBe(500);
    expect(report.totalExpense).toBe(150);
    expect(report.net).toBe(350);
    expect(report.closingBalance).toBe(1350);
    expect(report.rows.map((r) => r.runningBalance)).toEqual([1350, 1500, 1000]);
  });

  it('6. saveWorkbook returns Uint8Array that round-trips through XLSX.read with separated totals', async () => {
    const entries: LedgerRow[] = [
      // Deliberately out of chronological order
      makeRow({ id: 2, kind: 'expense', amount: 150, date: '2026-12-03', note: 'Tea' }),
      makeRow({ id: 1, kind: 'income', amount: 500, date: '2026-12-02', note: 'Sale' }),
    ];
    const wb = transactionsToExcel(entries, 1000);
    const bytes = await saveWorkbook(wb);
    expect(bytes).toBeInstanceOf(Uint8Array);

    const parsed = XLSX.read(bytes, { type: 'array' });
    expect(parsed.SheetNames).toEqual(['Summary', 'Transactions']);
    const txSheet = XLSX.utils.sheet_to_json<(string | number)[]>(parsed.Sheets['Transactions'], { header: 1 });
    // Header + Opening + 2 entries (sorted 12-02 then 12-03) + 3 totals rows
    expect(txSheet[1][1]).toBe('Opening Balance');
    expect(txSheet[2][0]).toBe('2026-12-02');
    expect(txSheet[2][6]).toBe(1500);
    expect(txSheet[3][0]).toBe('2026-12-03');
    expect(txSheet[3][6]).toBe(1350);
    expect(txSheet[4][1]).toBe('Total Income');
    expect(txSheet[4][5]).toBe(500);
    expect(txSheet[5][1]).toBe('Total Expense');
    expect(txSheet[5][5]).toBe(-150);
    expect(txSheet[6][1]).toBe('Net (Income - Expense)');
    expect(txSheet[6][5]).toBe(350);
    expect(txSheet[6][6]).toBe(1350);
  });
});
