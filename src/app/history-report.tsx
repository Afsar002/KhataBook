/**
 * Older Entries — pushed from the Cashbook's summary card. Browse the ledger by
 * duration (This Month default) and download the range as a PDF, or toggle to
 * the detailed History view for a full khata-style ledger of all transactions.
 */
import { router, useFocusEffect } from "expo-router";
import { ChevronRight, CircleHelp, Download } from "lucide-react-native";
import { useCallback, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Pressable,
    SectionList,
    StyleSheet,
    View,
} from "react-native";

import { Card } from "@/components/card";
import {
    DateRangePicker,
    currentMonthRange,
    type DateRange,
} from "@/components/date-range-picker";
import { EmptyState } from "@/components/empty-state";
import { feedback } from "@/components/feedback";
import { LargeButton } from "@/components/large-button";
import { PartyDayEntryCard } from "@/components/party-day-entry-card";
import { Screen } from "@/components/screen";
import { ScreenHeader } from "@/components/screen-header";
import { Segment } from "@/components/segment";
import { ThemedText } from "@/components/themed-text";
import { InterFonts, Radius, Spacing } from "@/constants/theme";
import {
    editRouteForLedgerRow,
    getOpeningBalanceBefore,
    listDaySummaries,
    listLedgerRange,
    runningCashInHand,
    type DayLedgerSummary,
} from "@/db/transaction-repo";
import { useResponsiveLayout } from "@/hooks/use-responsive";
import { useTheme } from "@/hooks/use-theme";
import type { LedgerRow } from "@/types";
import {
    formatDayMonth,
    formatINR,
    formatISOToDisplay,
} from "@/utils/format";
import { buildTransactionsPdf } from "@/utils/pdf";
import {
    computeHistoryReport,
    ledgerOutIn,
    type LedgerDayGroup,
    type LedgerRowWithBalance,
} from "@/utils/report-ledger";
import { writeAndShareFile } from "@/utils/share";

type ReportView = "daily" | "history";

function ledgerNote(row: LedgerRow): string {
  const main = (row.categoryName ?? row.accountName ?? "").trim();
  const note = (row.note ?? "").trim();
  if (main && note) return `${main} · ${note}`;
  return main || note;
}

export default function HistoryReportScreen() {
  const theme = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [view, setView] = useState<ReportView>("daily");
  const [range, setRange] = useState<DateRange>(() => currentMonthRange());

  return (
    <Screen scroll={false}>
      <View style={[styles.column, { maxWidth: contentMaxWidth }]}>
        <ScreenHeader
          title="Older Entries"
          right={
            <Pressable
              onPress={() =>
                feedback.toast({
                  message:
                    "Pick a date range, or toggle to Detailed History for all entries.",
                  tone: "info",
                })
              }
              accessibilityRole="button"
              accessibilityLabel="Help"
              hitSlop={8}
            >
              <CircleHelp size={22} color={theme.text} />
            </Pressable>
          }
        />

        <DateRangePicker value={range} onChange={setRange} />

        <Segment
          options={[
            { key: "daily", label: "Daily Balances" },
            { key: "history", label: "Detailed History" },
          ]}
          value={view}
          onChange={(key) => setView(key as ReportView)}
        />

        {view === "daily" ? (
          <ReportDaily from={range.from} to={range.to} />
        ) : (
          <ReportHistory from={range.from} to={range.to} />
        )}
      </View>
    </Screen>
  );
}

function ReportDaily({ from, to }: { from?: string; to?: string }) {
  const theme = useTheme();
  const [days, setDays] = useState<DayLedgerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      setLoading(true);
      void listDaySummaries(from, to)
        .then((rows) => {
          if (!mounted) return;
          setDays(runningCashInHand(rows));
          setLoading(false);
        })
        .catch(() => {
          if (mounted) setLoading(false);
        });
      return () => {
        mounted = false;
      };
    }, [from, to]),
  );

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const data = await listLedgerRange(from, to);
      if (data.length === 0) {
        feedback.toast({
          message: "No transactions in this range.",
          tone: "info",
        });
        return;
      }
      const openingBalance = from ? await getOpeningBalanceBefore(from) : 0;
      const pdfBytes = await buildTransactionsPdf({
        dateFrom: from ?? "",
        dateTo: to ?? "",
        entries: data,
        openingBalance,
      });
      const rangeLabel =
        from && to ? `${from}-to-${to}` : (from ?? to ?? "all");
      await writeAndShareFile({
        filename: `dailykhata-transactions-${rangeLabel}.pdf`,
        content: pdfBytes,
        mimeType: "application/pdf",
        dialogTitle: "Save PDF",
      });
      feedback.toast({
        message: "Transactions PDF generated",
        tone: "success",
      });
    } catch (error) {
      feedback.toast({
        message: error instanceof Error ? error.message : String(error),
        tone: "error",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={styles.dailyRoot}>
      <View style={styles.dayHeader}>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.dayHeaderDate}
        >
          Date
        </ThemedText>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.dayHeaderCell}
        >
          Daily balance
        </ThemedText>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.dayHeaderCell}
        >
          Total balance
        </ThemedText>
        <View style={styles.dayHeaderChevron} />
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      ) : (
        <FlatList
          data={days}
          style={styles.dayList}
          keyExtractor={(item) => item.date}
          renderItem={({ item }) => {
            const dayBalance = item.income - item.expense;
            return (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/history-day/[date]",
                    params: { date: item.date },
                  })
                }
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.dayCard,
                  { backgroundColor: theme.card, borderColor: theme.border },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText style={styles.dayTitle}>
                  {formatDayMonth(item.date)}
                </ThemedText>
                <View style={styles.dayCenter}>
                  <ThemedText
                    style={[
                      styles.dayAmount,
                      { color: dayBalance >= 0 ? theme.income : theme.expense },
                    ]}
                  >
                    {formatINR(dayBalance)}
                  </ThemedText>
                </View>
                <View style={styles.dayRight}>
                  <ThemedText style={[styles.dayAmount, { color: theme.text }]}>
                    {formatINR(item.cashInHand)}
                  </ThemedText>
                </View>
                <ChevronRight size={20} color={theme.textSecondary} />
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <EmptyState
              type="entries"
              title="No entries in this period"
              message="Try a different date range."
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}

      <LargeButton
        title={exporting ? "Generating…" : "Download"}
        icon={Download}
        onPress={handleExport}
        height={52}
        disabled={exporting}
        style={{ ...styles.download, backgroundColor: theme.primary }}
      />
    </View>
  );
}

function ReportHistory({ from, to }: { from?: string; to?: string }) {
  const theme = useTheme();
  const [historyGroups, setHistoryGroups] = useState<LedgerDayGroup[]>([]);
  const [openingBalance, setOpeningBalance] = useState(0);
  const [totalIncome, setTotalIncome] = useState(0);
  const [totalExpense, setTotalExpense] = useState(0);
  const [closingBalance, setClosingBalance] = useState(0);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      setLoading(true);
      Promise.all([
        listLedgerRange(from, to),
        from ? getOpeningBalanceBefore(from) : Promise.resolve(0),
      ])
        .then(([data, open]) => {
          if (!mounted) return;
          const computed = computeHistoryReport(data, open);
          setOpeningBalance(computed.openingBalance);
          setTotalIncome(computed.totalIncome);
          setTotalExpense(computed.totalExpense);
          setClosingBalance(computed.closingBalance);
          setHistoryGroups(computed.groups);
          setLoading(false);
        })
        .catch(() => {
          if (mounted) setLoading(false);
        });
      return () => {
        mounted = false;
      };
    }, [from, to]),
  );

  const openHistoryEntry = useCallback((row: LedgerRow) => {
    const route = editRouteForLedgerRow(row);
    if (route) {
      router.push(route);
    }
  }, []);

  return (
    <View style={styles.historyWrap}>
      {/* Summary header: 2x2 ledger grid for crisp mobile scanning */}
      <Card style={styles.summaryCard} pad={false}>
        <View style={[styles.summaryRow, { borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
          <View style={styles.summaryCell}>
            <ThemedText type="small" themeColor="textSecondary">
              Opening balance
            </ThemedText>
            <ThemedText style={styles.summaryValue}>{formatINR(openingBalance)}</ThemedText>
          </View>
          <View style={[styles.summaryCell, { borderLeftColor: theme.border, borderLeftWidth: StyleSheet.hairlineWidth }]}>
            <ThemedText type="small" themeColor="textSecondary">
              Closing balance
            </ThemedText>
            <ThemedText style={[styles.summaryValue, styles.summaryTotal]}>
              {formatINR(closingBalance)}
            </ThemedText>
          </View>
        </View>
        <View style={styles.summaryRow}>
          <View style={styles.summaryCell}>
            <ThemedText type="small" themeColor="textSecondary">Total income</ThemedText>
            <ThemedText style={[styles.summaryValue, { color: theme.income }]}>
              {formatINR(totalIncome)}
            </ThemedText>
          </View>
          <View style={[styles.summaryCell, { borderLeftColor: theme.border, borderLeftWidth: StyleSheet.hairlineWidth }]}>
            <ThemedText type="small" themeColor="textSecondary">Total expense</ThemedText>
            <ThemedText style={[styles.summaryValue, { color: theme.expense }]}>
              {formatINR(totalExpense)}
            </ThemedText>
          </View>
        </View>
      </Card>

      {/* Opening Balance carry-forward row at the top of the transactions table. */}
      {from && (
        <View style={styles.openingRowWrap}>
          <PartyDayEntryCard
            time=""
            date={from}
            note="Opening Balance"
            give={null}
            receive={null}
            runningBalance={openingBalance}
          />
        </View>
      )}

      <View style={styles.columnHeaders}>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.columnHeaderTime}
        >
          Entries
        </ThemedText>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.columnHeaderGive}
        >
          Out
        </ThemedText>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.columnHeaderReceive}
        >
          In
        </ThemedText>
      </View>
      <SectionList
        sections={historyGroups}
        keyExtractor={(item, index) => `${item.kind}-${item.id}-${index}`}
        stickySectionHeadersEnabled={false}
        style={styles.historyList}
        contentContainerStyle={styles.historyContent}
        initialNumToRender={20}
        renderSectionHeader={({ section }) => (
          <CashDayHeader
            date={section.date}
            count={section.data.length}
            out={section.out}
            in={section.in}
          />
        )}
        renderItem={({ item }: { item: LedgerRowWithBalance }) => (
          <HistoryEntryRow item={item} onPress={() => openHistoryEntry(item)} />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        SectionSeparatorComponent={() => (
          <View style={styles.sectionSeparator} />
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.loading}>
              <ActivityIndicator size="small" color={theme.primary} />
            </View>
          ) : (
            <EmptyState
              type="entries"
              title="No entries found"
              message="No transactions match this date range."
            />
          )
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

function HistoryEntryRow({
  item,
  onPress,
}: {
  item: LedgerRowWithBalance;
  onPress: () => void;
}) {
  const { give, receive } = ledgerOutIn(item);
  const route = editRouteForLedgerRow(item);
  return (
    <PartyDayEntryCard
      time={item.time}
      date={item.date}
      note={ledgerNote(item)}
      give={give}
      receive={receive}
      runningBalance={item.runningBalance}
      hasAttachments={item.hasAttachments}
      onPress={route ? onPress : undefined}
    />
  );
}

function CashDayHeader({
  date,
  count,
  out,
  in: inTotal,
}: {
  date: string;
  count: number;
  out: number;
  in: number;
}) {
  const theme = useTheme();
  return (
    <View style={styles.dayGroupHeader}>
      <View style={styles.dayHeaderLeft}>
        <ThemedText type="smallBold">{formatISOToDisplay(date)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {count} {count === 1 ? "entry" : "entries"}
        </ThemedText>
      </View>
      <View style={styles.dayHeaderTotals}>
        {out > 0 ? (
          <ThemedText type="smallBold" style={[styles.dayHeaderTotalText, { color: theme.expense }]}>
            {formatINR(out)}
          </ThemedText>
        ) : null}
        {inTotal > 0 ? (
          <ThemedText type="smallBold" style={[styles.dayHeaderTotalText, { color: theme.income }]}>
            {formatINR(inTotal)}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: {
    flex: 1,
    width: "100%",
    alignSelf: "center",
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  dailyRoot: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  dayList: {
    flex: 1,
  },
  listContent: {
    paddingVertical: Spacing.one,
  },
  separator: {
    height: Spacing.two,
  },
  dayCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.card,
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  dayTitle: {
    fontFamily: InterFonts.semibold,
    fontSize: 15,
    minWidth: 72,
    fontVariant: ["tabular-nums"],
  },
  dayCenter: {
    flex: 1,
    alignItems: "flex-end",
    gap: Spacing.half,
  },
  dayRight: {
    flex: 1,
    alignItems: "flex-end",
    gap: Spacing.half,
  },
  dayAmount: {
    fontFamily: InterFonts.semibold,
    fontSize: 15,
    fontVariant: ["tabular-nums"],
  },
  dayHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  dayHeaderDate: {
    minWidth: 72,
    fontSize: 12,
    fontFamily: InterFonts.medium,
  },
  dayHeaderCell: {
    flex: 1,
    textAlign: "right",
    fontSize: 12,
    fontFamily: InterFonts.medium,
  },
  dayHeaderChevron: {
    width: 20,
  },
  download: {
    marginTop: Spacing.three,
    marginBottom: Spacing.three,
  },
  historyWrap: {
    flex: 1,
    gap: Spacing.two,
  },
  columnHeaders: {
    flexDirection: "row",
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    gap: Spacing.two,
  },
  columnHeaderTime: {
    flex: 2,
    textAlign: "left",
  },
  columnHeaderGive: {
    flex: 1,
    textAlign: "center",
  },
  columnHeaderReceive: {
    flex: 1,
    textAlign: "right",
  },
  historyList: {
    flex: 1,
  },
  historyContent: {
    paddingBottom: Spacing.four,
  },
  summaryCard: {
    borderWidth: 1,
    borderRadius: Radius.card,
    overflow: 'hidden',
  },
  summaryRow: {
    flexDirection: 'row',
  },
  summaryCell: {
    flex: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    gap: 2,
  },
  summaryValue: {
    fontFamily: InterFonts.semibold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  summaryTotal: {
    fontFamily: InterFonts.semibold,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  openingRowWrap: {
    paddingBottom: Spacing.one,
  },
  dayGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    gap: Spacing.two,
  },
  dayHeaderLeft: {
    flex: 1,
    gap: 2,
  },
  dayHeaderTotals: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  dayHeaderTotalText: {
    fontVariant: ["tabular-nums"],
  },
  sectionSeparator: {
    height: Spacing.two,
  },
});
