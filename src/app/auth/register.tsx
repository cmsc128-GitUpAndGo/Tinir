import { Link, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen } from '@/components/auth-screen';
import { CheckEmail } from '@/components/check-email';
import { Button, Choice, Notice, TextField } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { register, type RegistrationForm } from '@/services/auth';
import { backendError } from '@/services/errors';
import { validateRegistration, type FieldErrors, type SignupDelivery } from '@/services/registration';
import { returnPath, withReturnPath } from '@/services/return-path';

const empty: RegistrationForm = { role: null, full_name: '', email: '', password: '', contact_number: '', college_program: '' };

export default function RegisterScreen() {
  // Kept so that verifying the email, or logging in afterwards, returns to the listing the guest came from (FR2).
  const next = returnPath(useLocalSearchParams<{ next?: string }>().next);
  const back = next ? { href: next, label: 'Back to the listing' } : undefined;
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [registered, setRegistered] = useState<{ email: string; delivery: SignupDelivery } | null>(null);

  const set = <K extends keyof RegistrationForm>(key: K, value: RegistrationForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    // Clear a field's error as soon as the user edits it.
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const submit = async () => {
    setFormError(null);
    const checked = validateRegistration(form);
    if (!checked.ok) {
      setErrors(checked.fields);
      setFormError('Check the highlighted fields.');
      return;
    }
    setBusy(true);
    try {
      const { delivery } = await register(form, next);
      setRegistered({ email: checked.value.email, delivery });
      // Drop the password from memory once the account request is sent.
      setForm(empty);
    } catch (error) {
      const failure = backendError(error).error;
      setErrors(failure.fields ?? {});
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  if (registered) {
    return (
      <AuthScreen title="Check your email" back={back} hideTitle>
        <CheckEmail email={registered.email} delivery={registered.delivery} next={next} />
      </AuthScreen>
    );
  }

  const owner = form.role === 'owner';
  const registerParams = next ? { from: 'register', next: String(next) } : { from: 'register' };
  return (
    <AuthScreen title="Create an account" intro="Browse freely. An account lets students contact owners and owners post listings."
      back={back}>
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Account type">
        <ThemedText type="smallBold">I am a…</ThemedText>
        <Choice label="Student" description="Find a place and contact owners." selected={form.role === 'student'} onPress={() => set('role', 'student')} />
        <Choice label="Property owner" description="List bedspaces, rooms, or apartments." selected={owner} onPress={() => set('role', 'owner')} />
        {errors.role ? <ThemedText type="caption" themeColor="danger">{errors.role}</ThemedText> : null}
      </View>

      <View style={styles.group}>
        <TextField label="Full name" value={form.full_name} onChangeText={(v) => set('full_name', v)} error={errors.full_name}
          autoComplete="name" textContentType="name" autoCapitalize="words" maxLength={120} />
        <TextField label="Email" value={form.email} onChangeText={(v) => set('email', v)} error={errors.email}
          autoComplete="email" textContentType="emailAddress" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={255} />
        <TextField label="Password" value={form.password} onChangeText={(v) => set('password', v)} error={errors.password} secret
          hint="At least 8 characters with a letter and a number." autoComplete="new-password" textContentType="newPassword"
          autoCapitalize="none" autoCorrect={false} maxLength={128} />
        <TextField label="Contact number" value={form.contact_number} onChangeText={(v) => set('contact_number', v)} error={errors.contact_number}
          optional={!owner} hint={owner ? 'Shown to logged-in users on your listings.' : undefined}
          autoComplete="tel" textContentType="telephoneNumber" keyboardType="phone-pad" maxLength={20} />
        {form.role === 'student' && (
          <TextField label="College / program" value={form.college_program} onChangeText={(v) => set('college_program', v)}
            error={errors.college_program} optional placeholder="e.g. BS Computer Science" maxLength={120} />
        )}
      </View>

      <ThemedText type="caption" themeColor="textSecondary">
        We use your details to verify your account and connect students with owners. Owner contact details are shown
        only to logged-in users. By creating an account, you agree to the{' '}
        <Link href={{ pathname: '/auth/privacy', params: registerParams }}><ThemedText type="caption" themeColor="primary" style={styles.bold}>privacy notice and terms</ThemedText></Link>.
      </ThemedText>
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      <Button label="Create account" onPress={submit} busy={busy} />
      <View style={styles.links}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          Already have an account?{' '}
          <Link href={withReturnPath('/auth/login', next)} replace><ThemedText type="linkPrimary">Log in</ThemedText></Link>
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          Didn’t get a verification email?{' '}
          <Link href={{ pathname: '/auth/resend', params: registerParams }}><ThemedText type="linkPrimary">Resend it</ThemedText></Link>
        </ThemedText>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.three },
  links: { gap: Spacing.two },
  center: { textAlign: 'center' },
  bold: { fontWeight: 600 },
});
