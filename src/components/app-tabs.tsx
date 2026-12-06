import { NativeTabs } from 'expo-router/native-tabs';

import { useTheme } from '@/hooks/use-theme';
import { useViewer } from '@/lib/viewer-provider';
import { visibleAreas } from '@/services/access';

export default function AppTabs() {
  const theme = useTheme();
  // Each role gets its own tab set (FR5). Hidden tabs cannot be reached at all; screens still gate themselves.
  const shown = new Set(visibleAreas(useViewer().viewer));

  return (
    <NativeTabs
      backgroundColor={theme.background}
      indicatorColor={theme.tint}
      iconColor={{ default: theme.textSecondary, selected: theme.primary }}
      labelStyle={{ default: { color: theme.textSecondary }, selected: { color: theme.primary } }}>
      <NativeTabs.Trigger name="(browse)">
        <NativeTabs.Trigger.Label>Browse</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house" md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="saved" hidden={!shown.has('saved')}>
        <NativeTabs.Trigger.Label>Saved</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="heart" md="favorite_border" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="my-listings" hidden={!shown.has('my-listings')}>
        <NativeTabs.Trigger.Label>Listings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet.rectangle" md="home_work" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="inquiries" hidden={!shown.has('inquiries')}>
        <NativeTabs.Trigger.Label>Inquiries</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right" md="forum" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="person" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
