import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { ThemeColor } from '@/constants/theme';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Key facts about a listing, two to a row. */
export function FactGrid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

/** One fact: a short value over its label, e.g. "₱3,500" over "per month". */
export function Fact({ value, label, tone }: { value: ReactNode; label: string; tone?: ThemeColor }) {
  const theme = useTheme();
  return (
    <View style={[styles.fact, { backgroundColor: theme.background, borderColor: theme.border }]}>
      {typeof value === 'string' ? <ThemedText type="smallBold" themeColor={tone}>{value}</ThemedText> : value}
      <ThemedText type="caption" themeColor="textSecondary">{label}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  fact: { flexGrow: 1, flexBasis: '45%', minWidth: 0, borderRadius: Radius.md, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 2 },
});
