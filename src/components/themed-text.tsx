import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Type scale (UI overhaul): `title` 28 for screen titles, `subtitle` 20 for listing and sheet titles,
 * `section` 17 for section headings, `default` 16 body, `small`/`smallBold` 14 labels and buttons,
 * `caption` 13 for meta lines.
 */
export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'subtitle' | 'section' | 'small' | 'smallBold' | 'caption' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const color = theme[themeColor ?? (type === 'linkPrimary' ? 'primary' : 'text')];
  return <Text style={[{ color }, styles[type], style]} {...rest} />;
}

const styles = StyleSheet.create({
  title: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: -0.2 },
  subtitle: { fontSize: 20, lineHeight: 26, fontWeight: 600 },
  section: { fontSize: 17, lineHeight: 24, fontWeight: 700 },
  default: { fontSize: 16, lineHeight: 24, fontWeight: 400 },
  small: { fontSize: 14, lineHeight: 20, fontWeight: 500 },
  smallBold: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: 500 },
  link: { fontSize: 14, lineHeight: 20 },
  linkPrimary: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
