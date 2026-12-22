import { router, type Href } from 'expo-router';
import Head from 'expo-router/head';
import type { ReactElement, ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';

import { IconButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SiteFooter } from '@/components/ui/brand';
import { MaxContentWidth, Spacing, type ThemeColor } from '@/constants/theme';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
import { useTheme } from '@/hooks/use-theme';

/** Sets the browser tab title on web; native ignores it. */
export function PageTitle({ title }: { title: string }) {
  return <Head><title>{`${title} · Tinir`}</title></Head>;
}

/** Leaves a screen: back in history when there is one, otherwise to `fallback`. */
export function goBack(fallback: Href = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/** A 56 px bar with a back button, a centred title and optional actions on the right (NFR11). */
export function AppHeader({ title, back, backLabel = 'Back', right }: {
  title?: string; back?: () => void; backLabel?: string; right?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.side}>{back ? <IconButton icon="back" label={backLabel} onPress={back} tone="plain" /> : null}</View>
      <ThemedText type="smallBold" numberOfLines={1} style={styles.headerTitle} accessibilityRole="header">{title ?? ''}</ThemedText>
      <View style={[styles.side, styles.right]}>{right}</View>
    </View>
  );
}

/** The large title at the top of a tab screen, with an optional action beside it. */
export function ScreenTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <View style={styles.titleBlock}>
      <View style={styles.titleRow}>
        <ThemedText type="title" themeColor="primary" accessibilityRole="header" style={styles.flex}>{title}</ThemedText>
        {action}
      </View>
      {subtitle ? <ThemedText type="small" themeColor="textSecondary">{subtitle}</ThemedText> : null}
    </View>
  );
}

/** A bar pinned to the bottom of a screen for its main actions, its buttons kept to the content width. */
export function ActionBar({ children, width = MaxContentWidth }: { children: ReactNode; width?: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.actionBar, { borderTopColor: theme.border, backgroundColor: theme.background }]}>
      <View style={[styles.actionRow, { maxWidth: width }]}>{children}</View>
    </View>
  );
}

/**
 * Standard screen layout: optional app header, scrolling content capped at `width`, and an optional action
 * bar that stays above the tab bar. `pageTitle` names the browser tab on web, where the scroll ends with the
 * site footer from the wireframes unless the screen has its own action bar.
 */
export function Screen({ pageTitle, header, children, footer, width = MaxContentWidth, tabs = true, refreshControl, flush, canvas, background }: {
  pageTitle: string;
  header?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** False on screens shown without the tab bar (auth). */
  tabs?: boolean;
  refreshControl?: ReactElement<RefreshControlProps>;
  /** Content runs to the screen edges and top, for photo-led screens. */
  flush?: boolean;
  /** A soft grey backdrop so white cards stand out, as on the owner pages in the wireframes. */
  canvas?: boolean;
  /** Any other backdrop colour, such as the green wash behind the auth card. */
  background?: ThemeColor;
}) {
  const chrome = useChromeInsets({ tabs });
  const theme = useTheme();
  const siteFooter = Platform.OS === 'web' && !footer && tabs;
  return (
    <ThemedView style={[styles.screen, { paddingTop: flush ? 0 : chrome.top }, canvas && { backgroundColor: theme.canvas }, background && { backgroundColor: theme[background] }]}>
      <PageTitle title={pageTitle} />
      {header}
      <ScrollView
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={refreshControl}
        contentContainerStyle={[styles.scroll, { paddingBottom: siteFooter ? 0 : (footer ? 0 : chrome.bottom) + Spacing.five }]}>
        <View style={[styles.content, { maxWidth: width, paddingTop: header ? Spacing.two : chrome.gap }, flush && styles.flush]}>
          {children}
        </View>
        {siteFooter ? <SiteFooter bottomInset={chrome.bottom} /> : null}
      </ScrollView>
      {footer ? <View style={{ paddingBottom: chrome.bottom }}>{footer}</View> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: { flexGrow: 1, width: '100%', alignSelf: 'center', paddingHorizontal: Spacing.three, gap: Spacing.four },
  flush: { paddingHorizontal: 0, paddingTop: 0 },
  header: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.two, gap: Spacing.two },
  side: { minWidth: 48, flexDirection: 'row', alignItems: 'center' },
  right: { justifyContent: 'flex-end' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16 },
  titleBlock: { gap: Spacing.one },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  actionBar: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.three, borderTopWidth: StyleSheet.hairlineWidth },
  actionRow: { width: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
