/**
 * Design system for DailyKhata.
 *
 * Tokens are derived from `docs/05-design-system.md`:
 * - Primary / income color: green
 * - Danger / expense color: red
 * - Button radius: 16px
 * - Typography: Inter
 * - Icons: Lucide
 * - Spacing: 8px system
 * - Animation: 200ms
 * - Cards: rounded, minimal, glass (no gradients)
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#18181B',
    textSecondary: '#52525B',
    textMuted: '#71717A',
    background: '#F6F5F2',
    backgroundElement: '#EFEDE8',
    backgroundSelected: '#E4E1DA',
    card: '#FFFFFF',
    border: '#E2DFD7',
    primary: '#15803D',
    onPrimary: '#FFFFFF',
    income: '#15803D',
    expense: '#DC2626',
    danger: '#DC2626',
    onDanger: '#FFFFFF',
    info: '#2563EB',
    incomeSoft: '#E8F5EC',
    expenseSoft: '#FDECEC',
    primarySoft: '#E8F5EC',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    overlay: 'rgba(24, 24, 27, 0.45)',
  },
  dark: {
    text: '#F4F4F0',
    textSecondary: '#A1A1AA',
    textMuted: '#71717A',
    background: '#111210',
    backgroundElement: '#232622',
    backgroundSelected: '#2D312C',
    card: '#191B18',
    border: '#2E322C',
    primary: '#22C55E',
    onPrimary: '#0B140E',
    income: '#22C55E',
    expense: '#F87171',
    danger: '#DC2626',
    onDanger: '#FFFFFF',
    info: '#60A5FA',
    incomeSoft: '#14291C',
    expenseSoft: '#331819',
    primarySoft: '#14291C',
    warning: '#FBBF24',
    warningSoft: '#33280B',
    overlay: 'rgba(0, 0, 0, 0.60)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Loaded by expo-font using @expo-google-fonts/inter. */
export const InterFonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

/** 8px spacing system. */
export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 48,
  seven: 64,
} as const;

/** Corner radii (unified scale: 8 / 12 / 14 / 16 / pill). */
export const Radius = {
  sm: 8,
  input: 12,
  button: 14,
  card: 16,
  chip: 999,
} as const;

/** Animation duration in ms (docs: 180-200ms). */
export const AnimationDuration = 180;

/** Minimum tappable area (comfortable one-handed mobile targets). */
export const MinTouchTarget = 48;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
