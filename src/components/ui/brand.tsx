import { Link } from 'expo-router';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Spacing, WideContentWidth } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The Tinir wordmark: a house and the name, in Tinir green or reversed on the footer. */
export function Logo({ size = 26, reversed }: { size?: number; reversed?: boolean }) {
  const theme = useTheme();
  const color = reversed ? theme.onBrand : theme.primary;
  return (
    <View style={styles.logo} accessible accessibilityRole="image" accessibilityLabel="Tinir">
      <Icon name="home" size={Math.round(size * 1.25)} tint={color} />
      <ThemedText style={[styles.word, { color, fontSize: size, lineHeight: Math.round(size * 1.2) }]}>Tinir</ThemedText>
    </View>
  );
}

/** The home link in the web top bar. */
export function LogoLink() {
  return (
    <Link href="/" asChild>
      <Pressable accessibilityRole="link" accessibilityLabel="Tinir home">
        <View style={styles.logoLink}><Logo /></View>
      </Pressable>
    </Link>
  );
}

/**
 * The dark green footer that closes every web page in the wireframes. It links only to pages that exist.
 * Native screens have the tab bar instead, so it renders nothing there.
 */
export function SiteFooter({ bottomInset = 0 }: { bottomInset?: number }) {
  const theme = useTheme();
  if (Platform.OS !== 'web') return null;
  return (
    <View style={[styles.footer, { backgroundColor: theme.brand, paddingBottom: Spacing.five + bottomInset }]}>
      <View style={styles.footerInner}>
        <View style={styles.links} accessibilityRole="list">
          <FooterLink href="/" label="Browse places" />
          <FooterLink href="/auth/privacy" label="Privacy notice and terms" />
        </View>
        <Logo size={22} reversed />
        <ThemedText type="caption" style={{ color: theme.onBrand }}>
          Copyright © {new Date().getFullYear()} Tinir. All rights reserved.
        </ThemedText>
      </View>
    </View>
  );
}

function FooterLink({ href, label }: { href: Parameters<typeof Link>[0]['href']; label: string }) {
  const theme = useTheme();
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link">
        <View style={styles.footerLink}><ThemedText type="small" style={{ color: theme.onBrand }}>{label}</ThemedText></View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  logo: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  word: { fontWeight: 800, letterSpacing: -0.5 },
  logoLink: { minHeight: 44, justifyContent: 'center' },
  footer: { width: '100%', paddingTop: Spacing.four, marginTop: Spacing.five },
  footerInner: { width: '100%', maxWidth: WideContentWidth, alignSelf: 'center', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: Spacing.five, rowGap: Spacing.one },
  footerLink: { minHeight: 44, justifyContent: 'center' },
});
