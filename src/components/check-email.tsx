import { router, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Notice } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/parts';
import { Spacing } from '@/constants/theme';
import { useResendVerification } from '@/hooks/use-resend-verification';
import type { SignupDelivery } from '@/services/registration';
import { withReturnPath } from '@/services/return-path';

/**
 * Pending-verification panel shown after signup (FR3). The address is only kept in memory. `unconfirmed`
 * means Auth throttled email, so the panel makes no claim that a link was sent (NFR12).
 */
export function CheckEmail({ email, delivery = 'sent', next = null }: { email: string; delivery?: SignupDelivery; next?: Href | null }) {
  const { resend, busy, remaining, result } = useResendVerification(true, next);
  const sent = delivery === 'sent';
  return (
    <View style={styles.panel}>
      <EmptyState icon="mail" title="Check your email"
        body={sent
          ? `We sent a verification link to ${email}. Open it on this device to finish. It expires after 24 hours.`
          : `Your registration was received, but we couldn’t confirm the email went out. If no link reaches ${email} in a few minutes, resend it below.`} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        Until you verify, you can browse listings but can’t send inquiries, save listings, or post listings.
      </ThemedText>
      {result && <Notice tone={result.tone}>{result.message}</Notice>}
      <Button
        variant="secondary"
        label={remaining > 0 ? `Resend in ${remaining}s` : 'Resend verification email'}
        busy={busy}
        disabled={remaining > 0}
        onPress={() => resend(email)}
      />
      <Button variant="secondary" label="Go to log in" onPress={() => router.replace(withReturnPath('/auth/login', next))} />
      <ThemedText type="caption" themeColor="textSecondary" style={styles.center}>
        No email? Check spam. An address that already has an account gets no new link.
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: Spacing.three },
  center: { textAlign: 'center' },
});
