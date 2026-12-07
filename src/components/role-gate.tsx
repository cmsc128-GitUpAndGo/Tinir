import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button } from '@/components/form';
import { Screen, ScreenTitle } from '@/components/screen';
import type { IconName } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/parts';
import { Spacing } from '@/constants/theme';
import { useViewer } from '@/lib/viewer-provider';
import { access, type Area } from '@/services/access';
import type { Profile } from '@/services/contracts';

const AREA_COPY: Record<Area, { title: string; roles: string; purpose: string; icon: IconName; pitch: string }> = {
  browse: { title: 'Browse', roles: 'everyone', purpose: 'browse listings', icon: 'home', pitch: '' },
  account: { title: 'Account', roles: 'everyone', purpose: 'manage your account', icon: 'account', pitch: '' },
  saved: {
    title: 'Saved', roles: 'students', purpose: 'save places and compare them later', icon: 'saved',
    pitch: 'Keep a shortlist',
  },
  inquiries: {
    title: 'Inquiries', roles: 'students and property owners', purpose: 'send and answer inquiries', icon: 'inquiries',
    pitch: 'Ask owners, track replies',
  },
  'my-listings': {
    title: 'My listings', roles: 'property owners', purpose: 'post and manage your listings', icon: 'listings',
    pitch: 'List your place',
  },
};

/**
 * Shows `children` only to viewers allowed into `area`. Typed URLs and deep links land here too, so a
 * guest is asked to log in and a wrong role is told the page is not for them. The backend still denies
 * the underlying requests on its own.
 */
export function RoleGate({ area, children }: { area: Area; children: (profile: Profile) => ReactNode }) {
  const { viewer, reload } = useViewer();
  const result = access(area, viewer);
  if (result.allowed && viewer.kind === 'member') return children(viewer.profile);

  const copy = AREA_COPY[area];
  const reason = result.allowed ? 'loading' : result.reason;
  return (
    <Screen pageTitle={copy.title}>
      <ScreenTitle title={copy.title} />
      {reason === 'loading' && <View style={styles.loading}><ActivityIndicator accessibilityLabel="Checking your account" /></View>}
      {reason === 'login' && (
        <EmptyState icon={copy.icon} title={copy.pitch} body={`Log in or create an account to ${copy.purpose}.`}>
          <Button label="Log in" onPress={() => router.push('/auth/login')} />
          <Button variant="secondary" label="Create an account" onPress={() => router.push('/auth/register')} />
        </EmptyState>
      )}
      {reason === 'wrong-role' && (
        <EmptyState icon="lock" title="Not available for your account" body={`This page is only for ${copy.roles}.`}>
          <Button variant="secondary" label="Back to browsing" onPress={() => router.replace('/')} />
        </EmptyState>
      )}
      {reason === 'unverified' && (
        <EmptyState icon="mail" title="Verify your email first" body={`Open the link we emailed you to ${copy.purpose}. You can keep browsing meanwhile.`}>
          <Button label="Go to account" onPress={() => router.replace('/account')} />
        </EmptyState>
      )}
      {reason === 'unknown' && viewer.kind === 'unknown' && (
        <EmptyState icon="error" title="Couldn’t load your account" body={viewer.message}>
          <Button variant="secondary" label="Try again" onPress={reload} />
        </EmptyState>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ loading: { paddingVertical: Spacing.six, alignItems: 'center' } });
