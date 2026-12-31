/**
 * Calendar range picker modal + compact trigger button.
 *
 * Uses local calendar `YYYY-MM-DD` strings exclusively (never `toISOString()`)
 * so timezone/UTC offsets cannot shift a selected day. Supports single-day
 * ranges (`from === to`), multi-day ranges, Apply, and Reset/Clear.
 */
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { InterFonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { parseISODate, todayISODate } from '@/utils/format';

export interface DateRange {
  from?: string;
  to?: string;
}

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

function toLocalISO(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Returns `{ from: firstOfCurrentMonth, to: today }` in local calendar dates. */
export function currentMonthRange(now = new Date()): DateRange {
  const year = now.getFullYear();
  const month = now.getMonth();
  return {
    from: toLocalISO(year, month, 1),
    to: toLocalISO(year, month, now.getDate()),
  };
}

function formatDayShortMonth(iso: string, includeYear: boolean): string {
  const d = parseISODate(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.getDate();
  const month = SHORT_MONTHS[d.getMonth()];
  return includeYear ? `${day} ${month} ${d.getFullYear()}` : `${day} ${month}`;
}

/** Compact display label for the trigger button, e.g. "1 Dec – 31 Dec 2026". */
export function formatCompactDateRange(from?: string, to?: string): string {
  if (from && to) {
    if (from === to) {
      return formatDayShortMonth(from, true);
    }
    const startYear = parseISODate(from).getFullYear();
    const endYear = parseISODate(to).getFullYear();
    const sameYear = !Number.isNaN(startYear) && startYear === endYear;
    return `${formatDayShortMonth(from, !sameYear)} – ${formatDayShortMonth(to, true)}`;
  }
  if (from) return `From ${formatDayShortMonth(from, true)}`;
  if (to) return `Up to ${formatDayShortMonth(to, true)}`;
  return 'All time';
}

function initialMonthFor(value: DateRange): { year: number; month: number } {
  const anchor = value.to ?? value.from ?? todayISODate();
  const d = parseISODate(anchor);
  if (!Number.isNaN(d.getTime())) {
    return { year: d.getFullYear(), month: d.getMonth() };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

type DateRangePickerProps = {
  value: DateRange;
  onChange: (next: DateRange) => void;
};

export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const theme = useTheme();
  const edgeTextColor = theme.onPrimary;
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState<string | undefined>(value.from);
  const [draftEnd, setDraftEnd] = useState<string | undefined>(value.to);
  const [pickingEnd, setPickingEnd] = useState(false);
  const [cursor, setCursor] = useState(() => initialMonthFor(value));

  useEffect(() => {
    if (open) {
      setDraftStart(value.from);
      setDraftEnd(value.to);
      setPickingEnd(false);
      setCursor(initialMonthFor({ from: value.from, to: value.to }));
    }
  }, [open, value.from, value.to]);

  const weeks = useMemo(() => {
    const firstWeekday = new Date(cursor.year, cursor.month, 1).getDay();
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    const rows: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cursor.year, cursor.month]);

  const stepMonth = (delta: number) => {
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const handleDayPress = (day: number) => {
    const iso = toLocalISO(cursor.year, cursor.month, day);
    if (!pickingEnd || !draftStart) {
      setDraftStart(iso);
      setDraftEnd(iso);
      setPickingEnd(true);
      return;
    }
    if (iso < draftStart) {
      setDraftEnd(draftStart);
      setDraftStart(iso);
    } else {
      setDraftEnd(iso);
    }
    setPickingEnd(false);
  };

  const handleReset = () => {
    setDraftStart(undefined);
    setDraftEnd(undefined);
    setPickingEnd(false);
    onChange({});
    setOpen(false);
  };

  const handleApply = () => {
    onChange(
      draftStart && draftEnd
        ? { from: draftStart, to: draftEnd }
        : draftStart
          ? { from: draftStart, to: draftStart }
          : {}
    );
    setOpen(false);
  };

  const activeLabel = formatCompactDateRange(value.from, value.to);
  const draftLabel = draftStart ? formatCompactDateRange(draftStart, draftEnd) : 'All time';
  const today = todayISODate();

  return (
    <>
      <Card style={styles.trigger} pad={false}>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Select date range: ${activeLabel}`}
          style={({ pressed }) => [styles.triggerPress, pressed && styles.pressed]}>
          <View style={styles.triggerLeft}>
            <CalendarDays size={18} color={theme.primary} />
            <ThemedText style={styles.triggerLabel} numberOfLines={1}>
              {activeLabel}
            </ThemedText>
          </View>
          <ChevronDown size={18} color={theme.textSecondary} />
        </Pressable>
      </Card>

      <Modal transparent visible={open} animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel="Close calendar" />
          <View style={[styles.dialog, { backgroundColor: theme.card, borderColor: theme.border, marginBottom: insets.bottom }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleWrap}>
                <ThemedText type="smallBold" style={styles.modalTitle}>
                  Select date range
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {pickingEnd ? 'Tap end date (or same day)' : draftLabel}
                </ThemedText>
              </View>
              <Pressable
                onPress={() => setOpen(false)}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.closeBtn}>
                <X size={20} color={theme.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.monthBar}>
              <Pressable
                onPress={() => stepMonth(-1)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                style={[styles.navBtn, { backgroundColor: theme.backgroundElement }]}>
                <ChevronLeft size={18} color={theme.text} />
              </Pressable>
              <ThemedText style={styles.monthLabel}>
                {FULL_MONTHS[cursor.month]} {cursor.year}
              </ThemedText>
              <Pressable
                onPress={() => stepMonth(1)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Next month"
                style={[styles.navBtn, { backgroundColor: theme.backgroundElement }]}>
                <ChevronRight size={18} color={theme.text} />
              </Pressable>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAYS.map((wd) => (
                <View key={wd} style={styles.dayCell}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.weekdayText}>
                    {wd}
                  </ThemedText>
                </View>
              ))}
            </View>

            <View style={styles.grid}>
              {weeks.map((week, wIdx) => (
                <View key={wIdx} style={styles.weekRow}>
                  {week.map((day, dIdx) => {
                    if (day === null) {
                      return <View key={dIdx} style={styles.dayCell} />;
                    }
                    const iso = toLocalISO(cursor.year, cursor.month, day);
                    const isStart = draftStart === iso;
                    const isEnd = draftEnd === iso;
                    const isEdge = isStart || isEnd;
                    const inRange = Boolean(draftStart && draftEnd && iso > draftStart && iso < draftEnd);
                    const isToday = iso === today;

                    return (
                      <Pressable
                        key={iso}
                        onPress={() => handleDayPress(day)}
                        accessibilityRole="button"
                        accessibilityLabel={iso}
                        accessibilityState={{ selected: isEdge }}
                        style={[
                          styles.dayCell,
                          inRange && { backgroundColor: theme.primarySoft },
                          isEdge && { backgroundColor: theme.primary, borderRadius: Spacing.two },
                          !isEdge && isToday && { borderWidth: 1, borderColor: theme.primary, borderRadius: Spacing.two },
                        ]}>
                        <ThemedText
                          style={[
                            styles.dayText,
                            inRange && { color: theme.primary, fontFamily: InterFonts.semibold },
                            isEdge && { color: edgeTextColor, fontFamily: InterFonts.bold },
                          ]}>
                          {day}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            <View style={styles.actions}>
              <Pressable
                onPress={handleReset}
                accessibilityRole="button"
                accessibilityLabel="Reset date range"
                style={({ pressed }) => [
                  styles.actionBtn,
                  { borderColor: theme.border, backgroundColor: theme.backgroundElement },
                  pressed && styles.pressed,
                ]}>
                <ThemedText style={styles.actionText}>Reset</ThemedText>
              </Pressable>
              <Pressable
                onPress={handleApply}
                accessibilityRole="button"
                accessibilityLabel="Apply date range"
                style={({ pressed }) => [
                  styles.actionBtn,
                  { borderColor: theme.primary, backgroundColor: theme.primary },
                  pressed && styles.pressed,
                ]}>
                <ThemedText style={[styles.actionText, { color: edgeTextColor }]}>Apply</ThemedText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    overflow: 'hidden',
  },
  triggerPress: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    minHeight: 48,
    gap: Spacing.two,
  },
  triggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flex: 1,
  },
  triggerLabel: {
    fontFamily: InterFonts.semibold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.8,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.three,
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  modalTitleWrap: {
    gap: 2,
    flex: 1,
  },
  modalTitle: {
    fontSize: 16,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.sm,
    marginRight: -Spacing.two,
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.one,
  },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontFamily: InterFonts.semibold,
    fontSize: 15,
  },
  grid: {
    gap: Spacing.one,
  },
  weekRow: {
    flexDirection: 'row',
  },
  dayCell: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayText: {
    fontSize: 12,
    fontFamily: InterFonts.medium,
  },
  dayText: {
    fontSize: 14,
    fontFamily: InterFonts.medium,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  actionBtn: {
    flex: 1,
    height: 48,
    borderRadius: Radius.button,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontFamily: InterFonts.semibold,
    fontSize: 15,
  },
});
