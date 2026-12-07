import { Link, router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Notice } from '@/components/form';
import { Screen, ScreenTitle } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Avatar, ListRow } from '@/components/ui/parts';
import { Spacing } from '@/constants/theme';
import { useResendVerification } from '@/hooks/use-resend-verification';
import { useViewer } from '@/lib/viewer-provider';
import { logout } from '@/services/auth';
import type { Profile } from '@/services/contracts';
import { LOGOUT_UNCONFIRMED } from '@/services/login';

const ACCOUNT_WIDTH = 560;

export default function AccountScreen() {
  const { viewer, reload } = useViewer();
  // Kept here, not in SignedIn, because logging out unmounts SignedIn before the warning can be read.
  // Each logout sets it afresh, so an earlier warning never outlives a later confirmed logout.
  const [logoutWarning, setLogoutWarning] = useState(false);
  const onLogout = (revoked: boolean) => setLogoutWarning(!revoked);
  return (
    <Screen pageTitle="Account" width={ACCOUNT_WIDTH}>
      <ScreenTitle title="Account" />
      {viewer.kind === 'loading' ? <View style={styles.loading}><ActivityIndicator accessibilityLabel="Loading account" /></View>
        : viewer.kind === 'guest' ? <SignedOut logoutWarning={logoutWarning} />
        : viewer.kind === 'unknown' ? <ProfileError message={viewer.message} onRetry={reload} onLogout={onLogout} />
        : <SignedIn current={viewer.profile} onLogout={onLogout} />}
    </Screen>
  );
}

function SignedOut({ logoutWarning }: { logoutWarning: boolean }) {
  return (
    <View style={styles.section}>
      {logoutWarning ? <Notice tone="error">{LOGOUT_UNCONFIRMED}</Notice> : null}
      <ThemedText themeColor="textSecondary">
        You’re browsing as a guest. Create an account to contact owners as a student, or to list a place as a property owner.
      </ThemedText>
      <Button label="Log in" onPress={() => router.push('/auth/login')} />
      <Button variant="secondary" label="Create an account" onPress={() => router.push('/auth/register')} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        Didn’t get a verification email?{' '}
        <Link href="/auth/resend"><ThemedText type="linkPrimary">Resend it</ThemedText></Link>
      </ThemedText>
    </View>
  );
}

type OnLogout = (revoked: boolean) => void;

async function signOut(setLeaving: (busy: boolean) => void, onLogout: OnLogout) {
  setLeaving(true);
  // Logout removes the local session before contacting Auth, so a failed revocation still signs this device out,
  // but the user is told the server could not confirm it (NFR12).
  try {
    const { revoked } = await logout();
    onLogout(revoked);
  } catch {
    onLogout(false);
  } finally {
    setLeaving(false);
  }
}

function ProfileError({ message, onRetry, onLogout }: { message: string; onRetry: () => void; onLogout: OnLogout }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <View style={styles.section}>
      <Notice tone="error" title="Couldn’t load your account">{message}</Notice>
      <Button variant="secondary" label="Try again" onPress={onRetry} />
      <Button variant="danger" icon="logout" label="Log out" busy={leaving} onPress={() => signOut(setLeaving, onLogout)} />
    </View>
  );
}

function SignedIn({ current, onLogout }: { current: Profile; onLogout: OnLogout }) {
  const [leaving, setLeaving] = useState(false);
  const { resend, busy, remaining, result } = useResendVerification();
  const owner = current.role === 'owner';
  const role = owner ? 'Property owner' : 'Student';

  return (
    <View style={styles.section}>
      {!current.email_verified ? (
        <View style={styles.section}>
          <Notice tone="warning" title="Verify your email">
            {`Until you do, you can browse but not save, ask, or post. We sent a link to ${current.email}.`}
          </Notice>
          {result && <Notice tone={result.tone}>{result.message}</Notice>}
          <Button label={remaining > 0 ? `Resend in ${remaining}s` : 'Resend verification email'}
            busy={busy} disabled={remaining > 0} onPress={() => resend(current.email)} />
        </View>
      ) : null}

      <View style={styles.identity}>
        <Avatar name={current.full_name} />
        <View style={styles.flex}>
          <ThemedText type="subtitle" numberOfLines={1}>{current.full_name}</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {role}{!owner && current.college_program ? ` · ${current.college_program}` : ''}
          </ThemedText>
        </View>
      </View>

      <View>
        <ListRow label="Email" value={current.email} />
        <ListRow label="Email status" right={current.email_verified ? (
          <View style={styles.status}>
            <Icon name="check" size={16} color="success" />
            <ThemedText type="smallBold" themeColor="success">Verified</ThemedText>
          </View>
        ) : <ThemedText type="smallBold" themeColor="warning">Not verified</ThemedText>} />
        {current.contact_number ? (
          <ListRow label="Contact number" detail={owner ? 'Shown to logged-in users on your listings' : undefined} value={current.contact_number} />
        ) : null}
        <ListRow label="Privacy notice and terms" icon="info" onPress={() => router.push({ pathname: '/auth/privacy', params: { from: 'account' } })} />
      </View>

      <Button variant="danger" icon="logout" label="Log out" busy={leaving} onPress={() => signOut(setLeaving, onLogout)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  section: { gap: Spacing.three },
  loading: { paddingVertical: Spacing.six, alignItems: 'center' },
  center: { textAlign: 'center' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  status: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
});
