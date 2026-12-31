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

  let runningPaise = Math.round(openingBalance * 100);
  let totalIncomePaise = 0;
  let totalExpensePaise = 0;
  const computed: LedgerRowWithBalance[] = [];

  for (const entry of chronological) {
    const amtPaise = Math.round(entry.amount * 100);
    if (entry.entryKind === 'opening') {
      // Opening entries within the range seed the running balance without
      // inflating totalIncome / totalExpense.
      runningPaise += entry.kind === 'expense' ? -amtPaise : amtPaise;
    } else if (entry.kind === 'income') {
      runningPaise += amtPaise;
      totalIncomePaise += amtPaise;
    } else if (entry.kind === 'expense') {
      runningPaise -= amtPaise;
      totalExpensePaise += amtPaise;
    }
    computed.push({ ...entry, runningBalance: runningPaise / 100 });
  }

  const closingBalance = runningPaise / 100;
  const totalIncome = totalIncomePaise / 100;
  const totalExpense = totalExpensePaise / 100;
  const net = (totalIncomePaise - totalExpensePaise) / 100;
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
    if (give) group.out = (Math.round(group.out * 100) + Math.round(give * 100)) / 100;
    if (receive) group.in = (Math.round(group.in * 100) + Math.round(receive * 100)) / 100;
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
