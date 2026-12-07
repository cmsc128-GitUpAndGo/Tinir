import type { Href } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppHeader, goBack, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

const AUTH_WIDTH = 480;

/** Full-screen layout for auth routes, which render outside the tab bar. */
export function AuthScreen({ title, intro, back = { href: '/', label: 'Back to browsing' }, children, hideTitle }: {
  title: string; intro?: string; back?: { href: Href; label: string } | null; children: ReactNode;
  /** For screens that draw their own centred heading. */
  hideTitle?: boolean;
}) {
  return (
    <Screen
      pageTitle={title}
      tabs={false}
      width={AUTH_WIDTH}
      header={<AppHeader back={back ? () => goBack(back.href) : undefined} backLabel={back?.label} />}>
      {!hideTitle && (
        <View style={styles.header}>
          <ThemedText type="title" accessibilityRole="header">{title}</ThemedText>
          {intro ? <ThemedText themeColor="textSecondary">{intro}</ThemedText> : null}
        </View>
      )}
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.two },
});
