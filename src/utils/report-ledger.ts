/**
 * Strict chronological calculation and newest-first display grouping for the
 * Older Entries / History Report screen.
 *
 * Calculation order invariant:
 * 1. Sort filtered entries strictly chronologically (date ASC, createdAt ASC, id ASC).
 * 2. Walk forward from `openingBalance` (computed from entries strictly BEFORE `from`)
 *    to compute every row's `runningBalance` and all summary totals.
 * 3. ONLY AFTER balances and totals are finalized, sort rows newest-first
 *    (date DESC, createdAt DESC, id DESC) and group by date for display.
 */
import type { LedgerRow } from '@/types';

export type LedgerRowWithBalance = LedgerRow & { runningBalance: number };

export interface LedgerDayGroup {
  date: string;
  out: number;
  in: number;
  data: LedgerRowWithBalance[];
}

export interface HistoryReportResult {
  openingBalance: number;
  totalIncome: number;
  totalExpense: number;
  net: number;
  closingBalance: number;
  entryCount: number;
  rows: LedgerRowWithBalance[];
  groups: LedgerDayGroup[];
}

/** Out/In amounts for a single ledger row in the History table. */
export function ledgerOutIn(row: LedgerRow): {
  give: number | null;
  receive: number | null;
} {
  const amt = Math.abs(row.amount);
  if (row.kind === 'expense') return { give: amt, receive: null };
  if (row.kind === 'income') return { give: null, receive: amt };
  if (row.kind === 'transfer') {
    return row.amount < 0
      ? { give: amt, receive: null }
      : { give: null, receive: amt };
  }
  return { give: null, receive: null };
}

/** Chronological comparator: date ASC, then createdAt ASC, then id ASC. */
export function compareLedgerChronological(a: LedgerRow, b: LedgerRow): number {
  if (a.date !== b.date) {
    return a.date < b.date ? -1 : 1;
  }
  const ca = a.createdAt ?? '';
  const cb = b.createdAt ?? '';
  if (ca !== cb) {
    return ca < cb ? -1 : 1;
  }
  return a.id - b.id;
}

/** Display comparator: date DESC, then createdAt DESC, then id DESC. */
export function compareLedgerNewestFirst(a: LedgerRow, b: LedgerRow): number {
  return -compareLedgerChronological(a, b);
}

/**
 * Computes running balances and summary totals in strict chronological order,
 * then reverses/sorts the rows newest-first and groups them by day for display.
 */
export function computeHistoryReport(
  entries: LedgerRow[],
  openingBalance: number
): HistoryReportResult {
  const chronological = [...entries].sort(compareLedgerChronological);

  let running = openingBalance;
  let totalIncome = 0;
  let totalExpense = 0;
  const computed: LedgerRowWithBalance[] = [];

  for (const entry of chronological) {
    let runningAfter = running;
    if (entry.kind === 'income') {
      runningAfter += entry.amount;
      totalIncome += entry.amount;
    } else if (entry.kind === 'expense') {
      runningAfter -= entry.amount;
      totalExpense += entry.amount;
    }
    running = runningAfter;
    computed.push({ ...entry, runningBalance: runningAfter });
  }

  const closingBalance = running;
  const net = totalIncome - totalExpense;
  const entryCount = computed.length;

  // Reverse/sort strictly for display AFTER all running balances & totals are computed.
  const rows = computed.sort(compareLedgerNewestFirst);

  const byDate = new Map<string, LedgerDayGroup>();
  for (const row of rows) {
    let group = byDate.get(row.date);
    if (!group) {
      group = { date: row.date, out: 0, in: 0, data: [] };
      byDate.set(row.date, group);
    }
    group.data.push(row);
    const { give, receive } = ledgerOutIn(row);
    if (give) group.out += give;
    if (receive) group.in += receive;
  }

  return {
    openingBalance,
    totalIncome,
    totalExpense,
    net,
    closingBalance,
    entryCount,
    rows,
    groups: Array.from(byDate.values()),
  };
}
