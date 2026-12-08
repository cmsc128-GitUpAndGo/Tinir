import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AuthScreen } from '@/components/auth-screen';
import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/parts';
import { Spacing } from '@/constants/theme';
import { useViewer } from '@/lib/viewer-provider';
import { completeVerification } from '@/services/auth';
import { returnPath, withReturnPath } from '@/services/return-path';
import { verificationStatus, type VerificationState } from '@/services/verification-status';

/**
 * Email verification landing (FR3). When signup started from a listing, the validated `next` path comes back
 * in the link so the user can return to it (FR2); sending an inquiry stays a separate action there.
 */
export default function VerificationCallback() {
  const { code, error, next: nextParam } = useLocalSearchParams<{ code?: string; error?: string; next?: string }>();
  const next = returnPath(nextParam);
  const started = useRef(false);
  const [state, setState] = useState<VerificationState>('pending');
  const { viewer } = useViewer();
  useEffect(() => {
    if (started.current || !code || error) return;
    started.current = true;
    const url = new URL('tinir://auth/callback'); url.searchParams.set('code', code);
    void completeVerification(url.toString())
      .then((outcome) => setState(outcome === 'signed-in' ? 'verified' : outcome))
      .catch(() => setState('failed'));
  }, [code, error]);
  const { message, tone, needsNewEmail } = verificationStatus({ code, error, state });
  const owner = viewer.kind === 'member' && viewer.profile.role === 'owner';

  return (
    <AuthScreen title="Email verification" back={null} hideTitle>
      {tone === 'info' ? (
        <View style={styles.pending} accessibilityLiveRegion="polite">
          <ActivityIndicator accessibilityLabel="Verifying your email" />
          <ThemedText themeColor="textSecondary">{message}</ThemedText>
        </View>
      ) : state === 'confirmed' ? (
        <EmptyState icon="check" tone="success" title="Your email is verified" body={message}>
          <Button label="Log in" onPress={() => router.replace(withReturnPath('/auth/login', next))} />
        </EmptyState>
      ) : state === 'unconfirmed' ? (
        <EmptyState icon="error" title="Log in to finish" body={message}>
          <Button label="Log in" onPress={() => router.replace(withReturnPath('/auth/login', next))} />
          <Button variant="secondary" label="Send a new link" onPress={() => router.replace('/auth/resend')} />
        </EmptyState>
      ) : tone === 'success' ? (
        <EmptyState icon="check" tone="success" title="Your email is verified"
          body={owner ? 'You’re signed in as a property owner. Add your first place so students can find it.' : 'You’re signed in. Save places and contact owners from any listing.'}>
          {next ? <Button label="Back to the listing" onPress={() => router.replace(next)} /> : null}
          {!next && owner ? <Button label="Add your first listing" icon="add" onPress={() => router.replace('/my-listings/new')} /> : null}
          <Button variant={next || owner ? 'secondary' : 'primary'} label="Browse places" onPress={() => router.replace('/')} />
        </EmptyState>
      ) : (
        <EmptyState icon="error" tone="danger" title={code && !error ? 'Verification didn’t work' : 'This link has expired'} body={message}>
          {needsNewEmail ? <Button label="Send a new link" onPress={() => router.replace('/auth/resend')} /> : null}
          <Button variant="secondary" label="Go to log in" onPress={() => router.replace('/auth/login')} />
        </EmptyState>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  pending: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.six },
});
