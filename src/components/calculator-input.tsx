/**
 * Calculator input with custom on-screen keypad.
 * Mock input (Pressable) — native keyboard NEVER appears.
 * Shows expression + live evaluated result + blinking cursor.
 * Integrates with CalculatorKeypad via onKeyPress.
 * Passes computed value to parent via onChangeAmount.
 * Keypad appears as a full-width bottom sheet covering 48% of the screen
 * height (like a native keyboard). It shows when the amount input is tapped
 * and dismisses when "=" is pressed or the user taps outside the keypad.
 * Keypad layout: C × ÷ ⌫ / 7 8 9 - / 4 5 6 + / 1 2 3 + / 0 . =
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalculatorKeypad } from '@/components/calculator-keypad';
import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { AnimationDuration, InterFonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { evaluateExpression, formatResult } from '@/utils/calculator';

type CalculatorInputProps = {
  /** Initial expression string */
  initialValue?: string;
  /** Called when a key is pressed (for keypad integration) */
  onKeyPress?: (key: string) => void;
  /** Called when = is pressed and expression is evaluated */
  onChangeAmount?: (value: number) => void;
  /** Placeholder when empty */
  placeholder?: string;
  /** Accessibility label */
  accessibilityLabel?: string;
  /** Disabled state */
  disabled?: boolean;
};

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
/** Keypad covers 48% of the screen height (increased by 20%). */
const KEYPAD_HEIGHT_RATIO = 0.48;

export function CalculatorInput({
  initialValue = '',
  onKeyPress,
  onChangeAmount,
  placeholder = 'Enter amount',
  accessibilityLabel = 'Calculator amount input',
  disabled = false,
}: CalculatorInputProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [expression, setExpression] = useState(initialValue);

  useEffect(() => {
    setExpression(initialValue);
  }, [initialValue]);
  const [showCursor, setShowCursor] = useState(true);
  const [isFocused, setIsFocused] = useState(false);
  const cursorTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [keypadAnim] = useState(() => new Animated.Value(SCREEN_HEIGHT));
  const keypadVisibleRef = useRef(false);

  const keypadHeight = Math.round(SCREEN_HEIGHT * KEYPAD_HEIGHT_RATIO);

  // Blinking cursor
  useEffect(() => {
    cursorTimerRef.current = setInterval(() => {
      setShowCursor((prev) => !prev);
    }, 530);
    return () => {
      if (cursorTimerRef.current) clearInterval(cursorTimerRef.current);
    };
  }, []);

  // Animate keypad in/out
  const showKeypad = () => {
    if (keypadVisibleRef.current) return;
    keypadVisibleRef.current = true;
    setIsFocused(true);
    Animated.timing(keypadAnim, {
      toValue: 0,
      duration: AnimationDuration,
      useNativeDriver: true,
    }).start();
  };

  const hideKeypad = () => {
    if (!keypadVisibleRef.current) return;
    keypadVisibleRef.current = false;
    Animated.timing(keypadAnim, {
      toValue: SCREEN_HEIGHT,
      duration: AnimationDuration,
      useNativeDriver: true,
    }).start(() => {
      setIsFocused(false);
    });
  };

  const handleFocus = () => {
    if (!disabled) {
      setShowCursor(true);
      if (cursorTimerRef.current) clearInterval(cursorTimerRef.current);
      cursorTimerRef.current = setInterval(() => {
        setShowCursor((prev) => !prev);
      }, 530);
      showKeypad();
    }
  };

  // Live evaluation
  const liveResult = evaluateExpression(expression);
  const hasValidResult = isFinite(liveResult) && !isNaN(liveResult);
  const invalid = expression.length > 0 && !hasValidResult;

  const handleKeyPress = (key: string) => {
    // Every path (including 'C' / backspace / '=') must respect `disabled` —
    // the backdrop press can reach here even when the input is disabled.
    if (disabled) return;

    let newExpression = expression;

    switch (key) {
      case 'C':
        newExpression = '';
        break;
      case 'backspace':
        newExpression = expression.slice(0, -1);
        break;
      case '=':
        if (hasValidResult) {
          const formatted = formatResult(liveResult);
          setExpression(formatted);
          onChangeAmount?.(liveResult);
        }
        hideKeypad();
        return;
      case 'submit': // Internal: submit without hiding (for backdrop tap)
        if (hasValidResult) {
          const formatted = formatResult(liveResult);
          setExpression(formatted);
          onChangeAmount?.(liveResult);
        }
        return;
      default:
        // Numbers, operators, decimal
        // Prevent multiple operators in a row
        const lastChar = expression.slice(-1);
        const isOperator = ['+', '-', '×', '÷'].includes(key);
        if (isOperator && (expression === '' || ['+', '-', '×', '÷'].includes(lastChar))) {
          // Replace last operator if user types another
          if (['+', '-', '×', '÷'].includes(lastChar)) {
            newExpression = expression.slice(0, -1) + key;
          }
          // Don't allow operator as first char (except minus for negative)
          else if (key !== '-') {
            return;
          }
        }
        // Prevent multiple decimals in a number
        if (key === '.') {
          const lastNumberMatch = expression.match(/([0-9]*)$/);
          if (lastNumberMatch && lastNumberMatch[1].includes('.')) {
            return;
          }
        }
        newExpression = expression + key;
        break;
    }

    setExpression(newExpression);
    onKeyPress?.(key);
  };

  const displayExpression = expression || placeholder;

  return (
    <View style={styles.wrap} accessibilityLabel={accessibilityLabel}>
      <Card style={[styles.inputCard, { backgroundColor: theme.card }]} pad={false}>
        <Pressable
          onPress={handleFocus}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={
            expression
              ? `${accessibilityLabel}: ${invalid ? `invalid expression ${expression}` : expression}`
              : accessibilityLabel
          }
          accessibilityHint={
            invalid
              ? 'The expression cannot be evaluated — clear it or fix it.'
              : 'Opens the calculator keypad.'
          }
          aria-invalid={invalid}
          style={({ pressed }) => [
            styles.inputArea,
            pressed && { opacity: 0.8 },
            disabled && { opacity: 0.5 },
          ]}
          hitSlop={8}
        >
          <View style={styles.expressionRow}>
            <ThemedText
              type="title"
              style={[
                styles.expressionText,
                { color: expression ? theme.text : theme.textSecondary },
                { fontFamily: InterFonts.bold },
              ]}
              numberOfLines={1}
            >
              {displayExpression}
              {expression && showCursor && <ThemedText style={styles.cursor} themeColor="primary">|</ThemedText>}
            </ThemedText>
          </View>

          {hasValidResult && expression && (
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={styles.resultText}
              numberOfLines={1}
            >
              = {formatResult(liveResult)}
            </ThemedText>
          )}

          {!hasValidResult && expression && (
            <ThemedText
              type="small"
              themeColor="expense"
              style={styles.resultText}
              numberOfLines={1}
              accessibilityLabel="Invalid expression, cannot calculate"
            >
              Invalid expression
            </ThemedText>
          )}
        </Pressable>
      </Card>

      {/* Full-width keypad modal — covers 40% of the screen height, dismisses
          on "=" or when tapping outside the keypad. */}
      <Modal
        visible={isFocused}
        transparent
        statusBarTranslucent
        animationType="none"
        onRequestClose={hideKeypad}
      >
        <View style={styles.modalRoot}>
          {/* Backdrop — tap outside the keypad submits the amount (like "="),
              then hides the keypad. */}
          <Pressable
            style={styles.backdrop}
            onPress={() => {
              handleKeyPress('submit');
              hideKeypad();
            }}
            accessibilityRole="button"
            accessibilityLabel={
              hasValidResult ? 'Close keypad and submit amount' : 'Close keypad'
            }
            hitSlop={{ top: 0, left: 0, right: 0, bottom: 0 }}
          />
          {/* Keypad sheet — full width, 40% of screen height */}
          <Animated.View
            style={[
              styles.keypadSheet,
              {
                height: keypadHeight,
                backgroundColor: theme.background,
                transform: [{ translateY: keypadAnim }],
              },
            ]}
          >
            <View style={[styles.keypadHandle, { backgroundColor: theme.border }]} />
            <CalculatorKeypad onKeyPress={handleKeyPress} disabled={disabled} />
            <View style={{ height: insets.bottom }} />
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    width: '100%',
  },
  inputCard: {},
  inputArea: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    minHeight: 90,
    justifyContent: 'center',
  },
  expressionRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.one,
  },
  expressionText: {
    fontSize: 34,
    lineHeight: 42,
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  cursor: {
    fontSize: 34,
    lineHeight: 42,
    fontFamily: InterFonts.semibold,
  },
  resultText: {
    marginTop: Spacing.one,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: InterFonts.medium,
    fontVariant: ['tabular-nums'],
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent', // Important: allows touch to pass through to keypad
  },
  keypadSheet: {
    width: '100%',
    borderTopLeftRadius: Radius.button,
    borderTopRightRadius: Radius.button,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
    overflow: 'hidden',
  },
  keypadHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: Radius.chip,
    marginTop: Spacing.two,
    marginBottom: Spacing.one,
  },
});