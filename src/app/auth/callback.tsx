import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { AuthScreen } from '@/components/auth-screen';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/parts';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/lib/supabase/session-provider';
import { useViewer } from '@/lib/viewer-provider';
import { completeVerification, logout } from '@/services/auth';
import { returnPath, withReturnPath } from '@/services/return-path';
import { verificationStatus, type VerificationState } from '@/services/verification-status';

const singleParam = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

function hashError(): string | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location.hash) return undefined;
  const hash = new URLSearchParams(window.location.hash.slice(1));
  return hash.has('error') ? hash.get('error') || 'error' : undefined;
}

/**
 * Email verification landing (FR3). When signup started from a listing, the validated `next` path comes back
 * in the link so the user can return to it (FR2); sending an inquiry stays a separate action there.
 */
export default function VerificationCallback() {
  const params = useLocalSearchParams<{ code?: string | string[]; error?: string | string[]; next?: string | string[] }>();
  const code = singleParam(params.code);
  const error = singleParam(params.error) || hashError();
  const next = returnPath(params.next);
  const [attempt, setAttempt] = useState<{ code: string; state: VerificationState } | null>(null);
  const [switching, setSwitching] = useState(false);
  const { session } = useSession();
  const { viewer } = useViewer();

  useEffect(() => {
    if (!code || error) return;
    let active = true;
    const url = new URL('tinir://auth/callback');
    url.searchParams.set('code', code);
    void completeVerification(url.toString())
      .then((outcome) => { if (active) setAttempt({ code, state: outcome === 'signed-in' ? 'verified' : outcome }); })
      .catch(() => { if (active) setAttempt({ code, state: 'failed' }); });
    return () => { active = false; };
  }, [code, error]);

  const state: VerificationState = code && attempt?.code === code ? attempt.state : 'pending';
  const status = verificationStatus({ code, error, state });
  const owner = viewer.kind === 'member' && viewer.profile.role === 'owner';
  const loginHref = withReturnPath('/auth/login', next);
  const resendHref: Href = next ? { pathname: '/auth/resend', params: { next: String(next) } } : '/auth/resend';

  const switchAccount = async () => {
    if (switching) return;
    setSwitching(true);
    try {
      await logout();
    } catch {
      // Local logout still lets the user reach the login screen.
    } finally {
      setSwitching(false);
    }
    router.replace(loginHref);
  };

  const signedInNote = `Another account is signed in on this ${Platform.OS === 'web' ? 'browser' : 'device'}. Sign out first to log in to another account.`;
  const body = session ? `${status.message} ${signedInNote}` : status.message;

  const loginButton = (variant: 'primary' | 'secondary' = 'primary') => (
    session ? (
      <Button variant={variant} label="Sign out and log in" busy={switching} onPress={() => void switchAccount()} />
    ) : (
      <Button variant={variant} label="Log in" onPress={() => router.replace(loginHref)} />
    )
  );

  const pending = (message: string) => (
    <View style={styles.pending} accessibilityLiveRegion="polite">
      <ActivityIndicator accessibilityLabel="Verifying your email" />
      <ThemedText themeColor="textSecondary">{message}</ThemedText>
    </View>
  );

  const content = (() => {
    switch (status.kind) {
      case 'pending':
        return pending(status.message);
      case 'verified':
        if (viewer.kind === 'loading') return pending('Loading your account…');
        return (
          <EmptyState icon="check" tone="success" title="Your email is verified"
            body={owner ? 'You’re signed in as a property owner. Add your first place so students can find it.' : 'You’re signed in. Save places and contact owners from any listing.'}>
            {next ? <Button label="Back to the listing" onPress={() => router.replace(next)} /> : null}
            {!next && owner ? <Button label="Add your first listing" icon="add" onPress={() => router.replace('/my-listings/new')} /> : null}
            <Button variant={next || owner ? 'secondary' : 'primary'} label="Browse places" onPress={() => router.replace('/')} />
          </EmptyState>
        );
      case 'confirmed':
        return (
          <EmptyState icon="check" tone="success" title="Your email is verified" body={body}>
            {loginButton('primary')}
          </EmptyState>
        );
      case 'unconfirmed':
        return (
          <EmptyState icon="error" title="Log in to finish" body={body}>
            {loginButton('primary')}
            <Button variant="secondary" label="Send a new link" disabled={switching} onPress={() => router.replace(resendHref)} />
          </EmptyState>
        );
      case 'failed':
        return (
          <EmptyState icon="error" tone="danger" title="Verification didn’t work" body={body}>
            {loginButton('primary')}
            <Button variant="secondary" label="Send a new link" disabled={switching} onPress={() => router.replace(resendHref)} />
          </EmptyState>
        );
      case 'invalid':
        return (
          <EmptyState icon="error" tone="danger" title="This link has expired" body={body}>
            <Button label="Send a new link" disabled={switching} onPress={() => router.replace(resendHref)} />
            {loginButton('secondary')}
          </EmptyState>
        );
    }
  })();

  return (
    <AuthScreen title="Email verification" back={null} hideTitle>
      {content}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  pending: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.six },
});
