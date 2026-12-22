import { Link, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthScreen } from '@/components/auth-screen';
import { CheckEmail } from '@/components/check-email';
import { Button, Notice, TextField } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { ListRow } from '@/components/ui/parts';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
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
  const [step, setStep] = useState(0);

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
      const first = STEP_FIELDS.findIndex((keys) => Object.keys(pick(checked.fields, keys)).length > 0);
      if (first >= 0) setStep(first);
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
      const fields = (failure.fields ?? {}) as FieldErrors;
      setErrors(fields);
      setFormError(failure.message);
      const first = STEP_FIELDS.findIndex((keys) => Object.keys(pick(fields, keys)).length > 0);
      if (first >= 0) setStep(first);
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
  const loginLink = (
    <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
      Already have an account?{' '}
      <Link href={withReturnPath('/auth/login', next)} replace><ThemedText type="linkPrimary">Log in</ThemedText></Link>
    </ThemedText>
  );

  /** Moves on only when this step's fields are valid; later steps' fields are checked when reached. */
  const advance = () => {
    setFormError(null);
    const checked = validateRegistration(form);
    const here = checked.ok ? {} : pick(checked.fields, STEP_FIELDS[step]);
    if (Object.keys(here).length) { setErrors(here); return; }
    setErrors({});
    setStep(step + 1);
  };

  if (step === 0) {
    return (
      <AuthScreen title="Choose how you’ll use Tinir" eyebrow="Step 1 of 3" back={back}>
        <StepProgress step={0} />
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Account type">
          <RoleCard icon="student" label="I’m a student" description="Browse places near UPV, save them, and contact owners."
            selected={form.role === 'student'} onPress={() => set('role', 'student')} />
          <RoleCard icon="building" label="I’m a property owner" description="List bedspaces, rooms, or apartments and answer inquiries."
            selected={owner} onPress={() => set('role', 'owner')} />
          {errors.role ? <ThemedText type="caption" themeColor="danger" accessibilityLiveRegion="polite">{errors.role}</ThemedText> : null}
        </View>
        <Button label="Continue" onPress={advance} />
        {loginLink}
      </AuthScreen>
    );
  }

  if (step === 1) {
    return (
      <AuthScreen title="Create your account" eyebrow="Step 2 of 3" intro="Enter your details to get started with Tinir." back={back}>
        <StepProgress step={1} />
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
        <View style={styles.row}>
          <View style={styles.flex}><Button variant="secondary" label="Back" onPress={() => setStep(0)} /></View>
          <View style={styles.flex}><Button label="Continue" onPress={advance} /></View>
        </View>
        {loginLink}
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Almost there!" eyebrow="Step 3 of 3" intro="Review your details and create your account." back={back}>
      <StepProgress step={2} />
      <View>
        <ListRow label="Account type" value={owner ? 'Property owner' : 'Student'} />
        <ListRow label="Full name" value={form.full_name.trim()} />
        <ListRow label="Email" value={form.email.trim()} />
        {form.contact_number?.trim() ? <ListRow label="Contact number" value={form.contact_number.trim()} /> : null}
        {form.role === 'student' && form.college_program?.trim() ? <ListRow label="College / program" value={form.college_program.trim()} /> : null}
      </View>
      <ThemedText type="caption" themeColor="textSecondary">
        We use your details to verify your account and connect students with owners. Owner contact details are shown
        only to logged-in users. By creating an account, you agree to the{' '}
        <Link href={{ pathname: '/auth/privacy', params: registerParams }}><ThemedText type="caption" themeColor="primary" style={styles.bold}>privacy notice and terms</ThemedText></Link>.
      </ThemedText>
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      <View style={styles.group}>
        <Button label="Create account" onPress={submit} busy={busy} />
        <Button variant="secondary" label="Back" onPress={() => setStep(1)} disabled={busy} />
      </View>
      <View style={styles.links}>
        {loginLink}
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          Didn’t get a verification email?{' '}
          <Link href={{ pathname: '/auth/resend', params: registerParams }}><ThemedText type="linkPrimary">Resend it</ThemedText></Link>
        </ThemedText>
      </View>
    </AuthScreen>
  );
}

/** The fields each step checks before Continue. */
const STEP_FIELDS: (keyof RegistrationForm)[][] = [
  ['role'],
  ['full_name', 'email', 'password', 'contact_number', 'college_program'],
  [],
];

function pick(fields: FieldErrors, keys: (keyof RegistrationForm)[]): FieldErrors {
  return Object.fromEntries(Object.entries(fields).filter(([key]) => keys.includes(key as keyof RegistrationForm))) as FieldErrors;
}

/** Three bars, filled up to the current step. */
function StepProgress({ step }: { step: number }) {
  const theme = useTheme();
  return (
    <View style={styles.progress} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 3, now: step + 1, text: `Step ${step + 1} of 3` }}>
      {[0, 1, 2].map((index) => (
        <View key={index} style={[styles.progressBar, { backgroundColor: index <= step ? theme.primary : theme.backgroundSelected }]} />
      ))}
    </View>
  );
}

/** An account type as the wireframes draw it: an icon, a title and what the account is for. */
function RoleCard({ icon, label, description, selected, onPress }: {
  icon: IconName; label: string; description: string; selected: boolean; onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`${label}. ${description}`} onPress={onPress}
      style={({ pressed }) => [
        styles.role,
        { borderColor: selected ? theme.primary : theme.border, backgroundColor: selected ? theme.tint : theme.backgroundElement },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.roleIcon, { backgroundColor: selected ? theme.primary : theme.backgroundSelected }]}>
        <Icon name={icon} size={26} color={selected ? 'onPrimary' : 'primary'} />
      </View>
      <View style={styles.flex}>
        <ThemedText type="section" themeColor={selected ? 'primary' : 'text'}>{label}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{description}</ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  group: { gap: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.two },
  links: { gap: Spacing.two },
  center: { textAlign: 'center' },
  bold: { fontWeight: 600 },
  pressed: { opacity: 0.8 },
  progress: { flexDirection: 'row', gap: Spacing.two },
  progressBar: { flex: 1, height: 8, borderRadius: 4 },
  role: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderWidth: 2, borderRadius: Radius.lg, minHeight: 88 },
  roleIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
});
