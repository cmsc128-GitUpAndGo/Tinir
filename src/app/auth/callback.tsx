import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { AuthScreen } from '@/components/auth-screen';
import { Button, Notice } from '@/components/form';
import { completeVerification } from '@/services/auth';
import { returnPath } from '@/services/return-path';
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
  useEffect(() => {
    if (started.current || !code || error) return;
    started.current = true;
    const url = new URL('tinir://auth/callback'); url.searchParams.set('code', code);
    void completeVerification(url.toString()).then(() => setState('verified')).catch(() => setState('failed'));
  }, [code, error]);
  const { message, needsNewEmail } = verificationStatus({ code, error, state });
  return (
    <AuthScreen title="Email verification">
      <Notice tone={state === 'verified' ? 'success' : needsNewEmail ? 'error' : 'info'}>{message}</Notice>
      {needsNewEmail ? <Button label="Send a new verification email" onPress={() => router.replace('/auth/resend')} /> : null}
      {next && state === 'verified' ? <Button label="Back to the listing" onPress={() => router.replace(next)} /> : null}
    </AuthScreen>
  );
}
