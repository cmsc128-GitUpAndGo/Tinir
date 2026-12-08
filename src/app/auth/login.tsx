import { Link, Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AuthScreen } from '@/components/auth-screen';
import { Button, Notice, TextField } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useResendVerification } from '@/hooks/use-resend-verification';
import { useSession } from '@/lib/supabase/session-provider';
import { useViewer } from '@/lib/viewer-provider';
import { login, type LoginForm } from '@/services/auth';
import { currentProfile } from '@/services/backend';
import { backendError } from '@/services/errors';
import { validateLogin, type LoginFields } from '@/services/login';
import { returnPath, withReturnPath } from '@/services/return-path';

const empty: LoginForm = { email: '', password: '' };

/** Where a login without a return path lands: owners on their listings, everyone else on Browse. */
async function homeFor(): Promise<Href> {
  const profile = await currentProfile().catch(() => null);
  return profile?.role === 'owner' ? '/my-listings' : '/';
}

export default function LoginScreen() {
  const { session, loading } = useSession();
  const { viewer } = useViewer();
  // A guest sent here from a listing (FR2) returns to that listing; nothing is sent on their behalf.
  const next = returnPath(useLocalSearchParams<{ next?: string }>().next);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<LoginFields>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const resend = useResendVerification();

  const set = (key: keyof LoginForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFormError(null);
  };

  const submit = async () => {
    setFormError(null);
    setUnverified(null);
    const checked = validateLogin(form);
    if (!checked.ok) { setErrors(checked.fields); return; }
    setBusy(true);
    try {
      await login(form);
      // Drop the password from memory once the session exists.
      setForm(empty);
      setLeaving(true);
      router.replace(next ?? await homeFor());
    } catch (error) {
      const failure = backendError(error).error;
      setErrors(failure.fields ?? {});
      setFormError(failure.message);
      if (failure.code === 'EMAIL_UNVERIFIED') setUnverified(checked.value.email);
    } finally {
      setBusy(false);
    }
  };

  // Someone already logged in (for example after a verification link) goes straight on.
  if (!loading && session && !busy && !leaving) {
    if (viewer.kind === 'loading') {
      return (
        <AuthScreen title="Log in" back={null} hideTitle>
          <View style={styles.pending} accessibilityLiveRegion="polite">
            <ActivityIndicator accessibilityLabel="Loading your account" />
          </View>
        </AuthScreen>
      );
    }
    const home: Href = viewer.kind === 'member' && viewer.profile.role === 'owner' ? '/my-listings' : '/';
    return <Redirect href={next ?? home} />;
  }

  return (
    <AuthScreen title="Log in" intro="Save places, ask owners questions, and track your inquiries."
      back={next ? { href: next, label: 'Back to the listing' } : undefined}>
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      {unverified ? (
        <View style={styles.group}>
          {resend.result && <Notice tone={resend.result.tone}>{resend.result.message}</Notice>}
          <Button variant="secondary" label={resend.remaining > 0 ? `Resend in ${resend.remaining}s` : 'Resend verification email'}
            busy={resend.busy} disabled={resend.remaining > 0} onPress={() => resend.resend(unverified)} />
        </View>
      ) : null}
      <View style={styles.group}>
        <TextField label="Email" value={form.email} onChangeText={(v) => set('email', v)} error={errors.email}
          autoComplete="email" textContentType="username" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
          maxLength={255} />
        <TextField label="Password" value={form.password} onChangeText={(v) => set('password', v)} error={errors.password} secret
          autoComplete="current-password" textContentType="password" autoCapitalize="none" autoCorrect={false} maxLength={128}
          onSubmitEditing={submit} returnKeyType="go" />
      </View>
      <Button label="Log in" onPress={submit} busy={busy} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        New to Tinir?{' '}
        <Link href={withReturnPath('/auth/register', next)} replace><ThemedText type="linkPrimary">Create an account</ThemedText></Link>
      </ThemedText>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.three },
  center: { textAlign: 'center' },
  pending: { alignItems: 'center', paddingVertical: Spacing.six },
});
