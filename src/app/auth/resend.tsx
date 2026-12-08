import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { AuthScreen } from '@/components/auth-screen';
import { Button, Notice, TextField } from '@/components/form';
import { useResendVerification } from '@/hooks/use-resend-verification';
import { returnPath, withReturnPath } from '@/services/return-path';

export default function ResendVerificationScreen() {
  const { from, next: nextParam } = useLocalSearchParams<{ from?: string; next?: string }>();
  const next = returnPath(nextParam);
  const [email, setEmail] = useState('');
  const { resend, busy, remaining, result } = useResendVerification(false, next);
  const back = from === 'register'
    ? { href: withReturnPath('/auth/register', next), label: 'Back to registration' }
    : { href: '/account' as const, label: 'Back to account' };
  return (
    <AuthScreen
      title="Resend verification"
      intro="Enter the email you signed up with. If the account still needs verifying, we’ll send a new link."
      back={back}>
      <TextField label="Email" value={email} onChangeText={setEmail} autoComplete="email" textContentType="emailAddress"
        keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={255}
        onSubmitEditing={() => { if (email.trim() && remaining === 0) void resend(email); }} returnKeyType="send" />
      {result && <Notice tone={result.tone}>{result.message}</Notice>}
      <Button
        label={remaining > 0 ? `Send again in ${remaining}s` : 'Send verification email'}
        busy={busy}
        disabled={remaining > 0 || !email.trim()}
        onPress={() => resend(email)}
      />
    </AuthScreen>
  );
}
