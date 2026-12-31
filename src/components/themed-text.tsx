import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, InterFonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
  /** Enables tabular numerals (`tabular-nums`) for aligned numbers, dates, and counts. */
  tabular?: boolean;
};

export function ThemedText({
  style,
  type = 'default',
  themeColor,
  tabular = false,
  ...rest
}: ThemedTextProps) {
  const theme = useTheme();

  return (
    <Text
      style={[
        { color: theme[themeColor ?? 'text'] },
        type === 'default' && styles.default,
        type === 'title' && styles.title,
        type === 'small' && styles.small,
        type === 'smallBold' && styles.smallBold,
        type === 'subtitle' && styles.subtitle,
        type === 'link' && styles.link,
        type === 'linkPrimary' && [styles.linkPrimary, { color: theme.primary }],
        type === 'code' && styles.code,
        tabular && styles.tabular,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  small: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: InterFonts.medium,
  },
  smallBold: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: InterFonts.semibold,
  },
  default: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: InterFonts.regular,
  },
  title: {
    fontSize: 32,
    fontFamily: InterFonts.semibold,
    lineHeight: 38,
  },
  subtitle: {
    fontSize: 24,
    lineHeight: 32,
    fontFamily: InterFonts.semibold,
  },
  link: {
    lineHeight: 24,
    fontSize: 14,
    fontFamily: InterFonts.medium,
  },
  linkPrimary: {
    lineHeight: 24,
    fontSize: 14,
    fontFamily: InterFonts.medium,
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 600 }) ?? 500,
    fontSize: 12,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
});
