import type { Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppHeader, goBack, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Logo } from '@/components/ui/brand';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const AUTH_WIDTH = 520;

/**
 * Full-screen layout for auth routes, which render outside the tab bar: the wireframes' white card with the
 * Tinir logo, on a light green backdrop.
 */
export function AuthScreen({ title, intro, back = { href: '/', label: 'Back to browsing' }, children, hideTitle, eyebrow }: {
  title: string; intro?: string; back?: { href: Href; label: string } | null; children: ReactNode;
  /** For screens that draw their own centred heading. */
  hideTitle?: boolean;
  /** A small line above the title, such as "Step 1 of 3". */
  eyebrow?: string;
}) {
  const theme = useTheme();
  return (
    <Screen
      pageTitle={title}
      tabs={false}
      background="tint"
      width={AUTH_WIDTH}
      header={<AppHeader back={back ? () => goBack(back.href) : undefined} backLabel={back?.label} />}>
      <View style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border, shadowColor: theme.text }]}>
        <View style={styles.logo}><Logo size={34} /></View>
        {!hideTitle && (
          <View style={styles.header}>
            {eyebrow ? <ThemedText type="caption" themeColor="primary" style={styles.eyebrow}>{eyebrow}</ThemedText> : null}
            <ThemedText type="title" accessibilityRole="header" style={styles.center}>{title}</ThemedText>
            {intro ? <ThemedText themeColor="textSecondary" style={styles.center}>{intro}</ThemedText> : null}
          </View>
        )}
        {children}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1, borderRadius: Radius.card, padding: Spacing.four, gap: Spacing.four, marginTop: Spacing.two,
    shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3,
  },
  logo: { alignItems: 'center' },
  header: { gap: Spacing.two, alignItems: 'center' },
  center: { textAlign: 'center' },
  eyebrow: { fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6 },
});
