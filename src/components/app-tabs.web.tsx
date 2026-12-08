import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import type { Href } from 'expo-router';
import type { ComponentRef, Ref } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaxContentWidth, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { WEB_BOTTOM_BAR_HEIGHT, WEB_TOP_BAR_FROM } from '@/hooks/use-chrome-insets';
import { useTheme } from '@/hooks/use-theme';
import { useWindowWidth } from '@/hooks/use-window-width';
import { useViewer } from '@/lib/viewer-provider';
import { visibleAreas, type Area } from '@/services/access';

import { ThemedText } from './themed-text';
import { Icon, type IconName } from './ui/icon';

const TABS: { area: Area; name: string; href: Href; label: string; icon: IconName }[] = [
  { area: 'browse', name: 'home', href: '/', label: 'Browse', icon: 'home' },
  { area: 'saved', name: 'saved', href: '/saved', label: 'Saved', icon: 'saved' },
  { area: 'my-listings', name: 'my-listings', href: '/my-listings', label: 'Listings', icon: 'listings' },
  { area: 'inquiries', name: 'inquiries', href: '/inquiries', label: 'Inquiries', icon: 'inquiries' },
  { area: 'account', name: 'account', href: '/account', label: 'Account', icon: 'account' },
];

/**
 * Web tabs. Phones get a bottom bar with icons and labels in thumb reach; wide windows get a top bar with
 * the Tinir name (NFR2). Each role sees its own tabs (FR5).
 * Every route stays registered so a typed URL reaches the screen, and its role gate decides what it shows.
 */
export default function AppTabs() {
  const shown = new Set(visibleAreas(useViewer().viewer));
  const top = useWindowWidth() >= WEB_TOP_BAR_FROM;
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList top={top}>
          {TABS.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
              <TabButton hidden={!shown.has(tab.area)} top={top} icon={tab.icon}>{tab.label}</TabButton>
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
  ref: _triggerRef,
  ...props
}: TabTriggerSlotProps & { hidden?: boolean; top?: boolean; icon: IconName }) {
  const theme = useTheme();
  if (hidden) return null;
  const color = isFocused ? 'primary' : 'textSecondary';
  return (
    <Pressable
      {...props}
      ref={_triggerRef as Ref<ComponentRef<typeof Pressable>>}
      style={({ pressed }) => [top ? styles.topTab : styles.bottomTab, top && isFocused && { backgroundColor: theme.backgroundSelected }, pressed && styles.pressed]}>
      <Icon name={icon} size={top ? 18 : 22} color={top ? (isFocused ? 'text' : 'textSecondary') : color} />
      <ThemedText type={top ? 'smallBold' : 'caption'} themeColor={top ? (isFocused ? 'text' : 'textSecondary') : color}
        style={!top && styles.bottomLabel}>
        {children}
      </ThemedText>
    </Pressable>
  );
}

export function CustomTabList({ top, ...props }: TabListProps & { top?: boolean }) {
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
    <View {...props} style={styles.topContainer}>
      <View style={[styles.topInner, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <ThemedText type="section" style={styles.brand}>Tinir</ThemedText>
        {props.children}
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
  bottomLabel: { fontSize: 11, lineHeight: 14, fontWeight: 600 },
  topContainer: {
    position: 'absolute', width: '100%', padding: Spacing.three, flexDirection: 'row', justifyContent: 'center',
  },
  topInner: {
    flexGrow: 1, maxWidth: MaxContentWidth, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, borderWidth: 1,
    borderRadius: Radius.pill, paddingVertical: Spacing.one, paddingLeft: Spacing.four, paddingRight: Spacing.one,
  },
  brand: { marginRight: 'auto' },
  topTab: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: TouchTarget, paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
  },
});
