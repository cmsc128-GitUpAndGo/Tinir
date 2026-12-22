import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import { Link, type Href } from 'expo-router';
import type { ComponentRef, Ref } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing, TouchTarget, WideContentWidth } from '@/constants/theme';
import { WEB_BOTTOM_BAR_HEIGHT, WEB_TOP_BAR_FROM, WEB_TOP_BAR_HEIGHT } from '@/hooks/use-chrome-insets';
import { useTheme } from '@/hooks/use-theme';
import { useWindowWidth } from '@/hooks/use-window-width';
import { useViewer } from '@/lib/viewer-provider';
import { visibleAreas, type Area, type Viewer } from '@/services/access';

import { ThemedText } from './themed-text';
import { LogoLink } from './ui/brand';
import { Icon, type IconName } from './ui/icon';

const TABS: { area: Area; name: string; href: Href; label: string; icon: IconName }[] = [
  { area: 'browse', name: 'home', href: '/', label: 'Browse', icon: 'home' },
  { area: 'saved', name: 'saved', href: '/saved', label: 'Saved', icon: 'saved' },
  { area: 'my-listings', name: 'my-listings', href: '/my-listings', label: 'Listings', icon: 'listings' },
  { area: 'inquiries', name: 'inquiries', href: '/inquiries', label: 'Inquiries', icon: 'inquiries' },
  { area: 'account', name: 'account', href: '/account', label: 'Account', icon: 'account' },
];

/**
 * Web tabs. Phones get a bottom bar with icons and labels in thumb reach; wide windows get the wireframes' top
 * bar: the Tinir logo, underlined text links, and Log In / Sign Up for guests or an avatar for members (NFR2).
 * Each role sees its own tabs (FR5). Every route stays registered so a typed URL reaches the screen, and its
 * role gate decides what it shows.
 */
export default function AppTabs() {
  const { viewer } = useViewer();
  const shown = new Set(visibleAreas(viewer));
  const top = useWindowWidth() >= WEB_TOP_BAR_FROM;
  const guest = viewer.kind === 'guest';
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList top={top} viewer={viewer}>
          {TABS.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
              <TabButton hidden={!shown.has(tab.area) || (top && tab.area === 'account' && guest)} top={top} icon={tab.icon}
                avatar={top && tab.area === 'account' ? viewer : undefined}>
                {tab.label}
              </TabButton>
            </TabTrigger>
          ))}
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({
  children,
  isFocused,
  hidden,
  top,
  icon,
  avatar,
  ref: _triggerRef,
  ...props
}: TabTriggerSlotProps & { hidden?: boolean; top?: boolean; icon: IconName; avatar?: Viewer }) {
  const theme = useTheme();
  if (hidden) return null;
  const ref = _triggerRef as Ref<ComponentRef<typeof Pressable>>;
  if (avatar) {
    const name = avatar.kind === 'member' ? avatar.profile.full_name : '';
    const initial = name.trim()[0]?.toUpperCase();
    return (
      <Pressable {...props} ref={ref} accessibilityLabel="Account"
        style={({ pressed }) => [styles.avatarTab, pressed && styles.pressed]}>
        <View style={[styles.avatar, { backgroundColor: theme.primary }, isFocused && { borderColor: theme.accent }]}>
          {initial ? <ThemedText type="section" themeColor="onPrimary">{initial}</ThemedText> : <Icon name="account" size={22} color="onPrimary" />}
        </View>
      </Pressable>
    );
  }
  if (top) {
    return (
      <Pressable {...props} ref={ref} style={({ pressed }) => [styles.topTab, pressed && styles.pressed]}>
        <ThemedText type="smallBold" themeColor="primary" style={styles.topLabel}>{children}</ThemedText>
        <View style={[styles.underline, { backgroundColor: isFocused ? theme.primary : 'transparent' }]} />
      </Pressable>
    );
  }
  const color = isFocused ? 'primary' : 'textSecondary';
  return (
    <Pressable {...props} ref={ref} style={({ pressed }) => [styles.bottomTab, pressed && styles.pressed]}>
      <View style={[styles.bottomIcon, isFocused && { backgroundColor: theme.tint }]}>
        <Icon name={icon} size={22} color={color} />
      </View>
      <ThemedText type="caption" themeColor={color} style={styles.bottomLabel}>{children}</ThemedText>
    </Pressable>
  );
}

export function CustomTabList({ top, viewer, ...props }: TabListProps & { top?: boolean; viewer: Viewer }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (!top) {
    return (
      <View {...props} style={[styles.bottomBar, {
        backgroundColor: theme.background, borderTopColor: theme.border, height: WEB_BOTTOM_BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom,
      }]}>
        {props.children}
      </View>
    );
  }
  return (
    <View {...props} style={[styles.topBar, { backgroundColor: theme.background, borderBottomColor: theme.border }]}>
      <View style={styles.topInner}>
        <LogoLink />
        <View style={styles.links}>{props.children}</View>
        {viewer.kind === 'guest' ? (
          <View style={styles.guest}>
            <Link href="/auth/login" asChild>
              <Pressable accessibilityRole="link">
                <View style={styles.login}><ThemedText type="smallBold">Log In</ThemedText></View>
              </Pressable>
            </Link>
            <Link href="/auth/register" asChild>
              <Pressable accessibilityRole="link">
                <View style={[styles.signup, { backgroundColor: theme.primary }]}>
                  <ThemedText type="smallBold" themeColor="onPrimary">Sign Up</ThemedText>
                </View>
              </Pressable>
            </Link>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  bottomBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth,
  },
  bottomTab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 44 },
  bottomIcon: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  bottomLabel: { fontSize: 11, lineHeight: 14, fontWeight: 600 },
  topBar: {
    position: 'absolute', width: '100%', height: WEB_TOP_BAR_HEIGHT, borderBottomWidth: 1,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
  },
  topInner: {
    flex: 1, width: '100%', maxWidth: WideContentWidth, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    gap: Spacing.four, paddingHorizontal: Spacing.four,
  },
  links: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, alignSelf: 'stretch' },
  topTab: { alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: Spacing.two, minHeight: TouchTarget },
  topLabel: { fontSize: 15 },
  underline: { position: 'absolute', left: Spacing.two, right: Spacing.two, bottom: 0, height: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  avatarTab: { marginLeft: 'auto', minHeight: TouchTarget, justifyContent: 'center' },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'transparent' },
  guest: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  login: { minHeight: TouchTarget, justifyContent: 'center', paddingHorizontal: Spacing.two },
  signup: { minHeight: TouchTarget, justifyContent: 'center', paddingHorizontal: Spacing.four, borderRadius: 999 },
});
