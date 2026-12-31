/**
 * Excel (.xlsx) export using SheetJS (xlsx).
 * Provides professional spreadsheet exports for DailyKhata.
 */

import * as XLSX from 'xlsx';
import type { LedgerRow, PartyDirection, PartyTransaction, PartyType } from '@/types';
import { PARTY_ACTIONS, actionForDirection } from '@/utils/party';
import { formatINR } from '@/utils/format';
import { compareLedgerChronological } from '@/utils/report-ledger';

/**
 * Creates a workbook with common styles applied.
 */
function createWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  wb.Props = {
    Title: 'DailyKhata Export',
    Subject: 'Financial Records',
    Author: 'DailyKhata',
    CreatedDate: new Date(),
  };
  return wb;
}

/**
 * Adds a sheet to workbook with data and applies standard formatting.
 */
function addSheet(
  wb: XLSX.WorkBook,
  name: string,
  headers: string[],
  data: (string | number)[][],
  columnWidths?: number[]
) {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...data]);

  // Set column widths
  if (columnWidths) {
    ws['!cols'] = columnWidths.map((w) => ({ wch: w }));
  } else {
    // Auto-size columns based on content
    ws['!cols'] = headers.map((_, i) => ({
      wch: Math.max(headers[i].length, ...data.map((row) => String(row[i] ?? '').length)) + 2,
    }));
  }

  // Note: SheetJS Community Edition (xlsx@0.18.5) ignores cell `.s` style
  // objects on write, so no dead style objects are attached here.
  XLSX.utils.book_append_sheet(wb, ws, name);
  return wb;
}

/**
 * Party statement → Excel workbook with running balance.
 */
export function partyStatementToExcel(
  name: string,
  phone: string,
  type: PartyType,
  balance: number,
  ledger: PartyTransactionWithRunningBalance[]
): XLSX.WorkBook {
  const wb = createWorkbook();

  // Summary sheet
  const summaryData = [
    ['Party Name', name],
    ['Phone', phone],
    ['Type', type === 'customer' ? 'Customer' : 'Supplier'],
    ['Total Debit (Out)', formatINR(ledger.filter((l) => isDebit(type, l.direction)).reduce((sum, l) => sum + l.amount, 0))],
    ['Total Credit (In)', formatINR(ledger.filter((l) => isCredit(type, l.direction)).reduce((sum, l) => sum + l.amount, 0))],
    ['Net Balance', formatINR(balance)],
  ];

  addSheet(wb, 'Summary', ['Field', 'Value'], summaryData, [25, 25]);

  // Statement sheet
  const statementData = ledger.map((l) => [
    l.date,
    l.note || PARTY_ACTIONS[actionForDirection(type, l.direction)].title,
    isDebit(type, l.direction) ? formatINR(l.amount) : '',
    isCredit(type, l.direction) ? formatINR(l.amount) : '',
    formatINR(l.runningBalance),
    l.note ?? '',
  ]);

  addSheet(wb, 'Statement', ['Date', 'Description', 'Debit', 'Credit', 'Running Balance', 'Notes'], statementData, [12, 20, 14, 14, 18, 30]);

  return wb;
}

/**
 * Transactions list → Excel workbook with carry-forward.
 * Sheet "Summary" — Opening Balance | Total Income | Total Expense | Closing Balance.
 * Sheet "Transactions" — Date | Type | Note | Category | Account | Amount | Balance
 *   (oldest → newest, with a synthetic Opening Balance row at the top and a
 *   Totals row at the bottom; Balance is the running carry-forward balance).
 */
export function transactionsToExcel(entries: LedgerRow[], openingBalance: number): XLSX.WorkBook {
  const wb = createWorkbook();

  // Sort strictly chronologically (oldest → newest) so running balance builds forward.
  const chronological = [...entries].sort(compareLedgerChronological);

  let totalIncomePaise = 0;
  let totalExpensePaise = 0;
  let runningPaise = Math.round(openingBalance * 100);

  // Transactions sheet rows: Date | Type | Note | Category | Account | Amount | Balance
  const txnData: (string | number)[][] = [];

  // Opening Balance carry-forward row at the top.
  txnData.push(['', 'Opening Balance', '', '', '', openingBalance, runningPaise / 100]);

  for (const e of chronological) {
    let type = '';
    let amount = 0;
    let category = '';
    let account = '';
    const amtPaise = Math.round(e.amount * 100);

    if (e.entryKind === 'opening') {
      type = 'Opening Balance';
      amount = e.amount;
      account = e.accountName ?? '';
      // Opening entries within the range don't move the running balance beyond
      // the carry-forward already seeded (matches the PDF report logic).
    } else if (e.kind === 'transfer') {
      type = 'Transfer';
      amount = e.amount;
      category = `${e.fromAccountName ?? ''} → ${e.toAccountName ?? ''}`;
      // Transfers net to zero for total balance.
    } else if (e.kind === 'income') {
      type = 'Income';
      amount = e.amount;
      totalIncomePaise += amtPaise;
      category = e.categoryName ?? '';
      account = e.accountName ?? '';
      runningPaise += amtPaise;
    } else {
      type = 'Expense';
      amount = -e.amount;
      totalExpensePaise += amtPaise;
      category = e.categoryName ?? '';
      account = e.accountName ?? '';
      runningPaise -= amtPaise;
    }

    txnData.push([e.date, type, e.note, category, account, amount, runningPaise / 100]);
  }

  const totalIncome = totalIncomePaise / 100;
  const totalExpense = totalExpensePaise / 100;
  const net = (totalIncomePaise - totalExpensePaise) / 100;
  const closingBalance = runningPaise / 100;

  // Summary sheet
  const summaryData = [
    ['Opening Balance', formatINR(openingBalance)],
    ['Total Income', formatINR(totalIncome)],
    ['Total Expense', formatINR(totalExpense)],
    ['Net (Income - Expense)', formatINR(net)],
    ['Closing Balance', formatINR(closingBalance)],
  ];
  addSheet(wb, 'Summary', ['Field', 'Value'], summaryData, [25, 25]);

  // Transactions sheet
  txnData.push(['', 'Total Income', '', '', '', totalIncome, '']);
  txnData.push(['', 'Total Expense', '', '', '', -totalExpense, '']);
  txnData.push(['', 'Net (Income - Expense)', '', '', '', net, closingBalance]);
  addSheet(wb, 'Transactions', ['Date', 'Type', 'Note', 'Category', 'Account', 'Amount', 'Balance'], txnData, [12, 22, 30, 20, 20, 16, 16]);

  return wb;
}

/**
 * Monthly report → Excel workbook with multiple sheets.
 */
export function monthlyReportToExcel(
  year: number,
  month: number,
  report: MonthlyReportData,
  parties: PartyWithBalance[]
): XLSX.WorkBook {
  const wb = createWorkbook();

  // Summary sheet
  const profit = report.summary.income - report.summary.expense;
  const summaryData = [
    ['Report Period', `${new Date(year, month).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}`],
    ['Generated', new Date().toLocaleString('en-IN')],
    [''],
    ['Income', formatINR(report.summary.income)],
    ['Expense', formatINR(report.summary.expense)],
    ['Profit / Loss', formatINR(profit)],
    [''],
    ['Money Out (Khata)', formatINR(report.party.given)],
    ['Money In (Khata)', formatINR(report.party.received)],
  ];
  addSheet(wb, 'Summary', ['Field', 'Value'], summaryData, [25, 25]);

  // Expenses breakdown
  const expData = report.expenses.map((e) => [e.name, formatINR(e.total)]);
  addSheet(wb, 'Expenses', ['Category', 'Total'], expData, [30, 18]);

  // Income breakdown
  const incData = report.incomes.map((i) => [i.name, formatINR(i.total)]);
  addSheet(wb, 'Income', ['Category', 'Total'], incData, [30, 18]);

  // Parties
  const partyData = parties.map((p) => [
    p.name,
    p.type === 'customer' ? 'Customer' : 'Supplier',
    p.phone ?? '',
    formatINR(p.openingBalance),
    formatINR(p.balance),
  ]);
  addSheet(wb, 'Parties', ['Name', 'Type', 'Phone', 'Opening Balance', 'Current Balance'], partyData, [25, 12, 18, 18, 18]);

  return wb;
}

/**
 * Save workbook to Uint8Array for sharing.
 */
export async function saveWorkbook(wb: XLSX.WorkBook): Promise<Uint8Array> {
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(buffer);
}

// Helper functions
function isDebit(type: PartyType, direction: PartyDirection): boolean {
  return (type === 'customer' && direction === 'out') || (type === 'supplier' && direction === 'in');
}

function isCredit(type: PartyType, direction: PartyDirection): boolean {
  return (type === 'customer' && direction === 'in') || (type === 'supplier' && direction === 'out');
}

interface PartyTransactionWithRunningBalance extends PartyTransaction {
  runningBalance: number;
}

interface MonthlyReportData {
  summary: { income: number; expense: number };
  expenses: { name: string; total: number }[];
  incomes: { name: string; total: number }[];
  party: { given: number; received: number };
}

interface PartyWithBalance {
  id: number;
  name: string;
  type: PartyType;
  phone: string;
  openingBalance: number;
  balance: number;
}