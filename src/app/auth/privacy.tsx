import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen } from '@/components/auth-screen';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

/**
 * Privacy notice and terms, opened from registration or from Account (REQUIREMENTS §6, NFR7). Not a claim of
 * legal certification. Auth screens sit outside the tab navigator, so there is no history to go back to and
 * Back returns to whichever screen opened this one.
 */
export default function PrivacyScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const back = from === 'account'
    ? { href: '/account' as const, label: 'Back to account' }
    : { href: '/auth/register' as const, label: 'Back to registration' };
  return (
    <AuthScreen
      title="Privacy notice and terms"
      intro="What Tinir collects when you register, why, and who can see it."
      back={back}>
      <Section title="What we collect">
        <Item>Your full name, email address, and password. The password is stored only as a secure hash by our sign-in provider.</Item>
        <Item>Whether you are a Student or a Property Owner.</Item>
        <Item>A contact number: required for property owners, optional for students.</Item>
        <Item>Your college or program: optional, and only for students.</Item>
        <Item>When you use Tinir, we store the listings, saved properties, or inquiries you create.</Item>
      </Section>

      <Section title="Why we collect it">
        <Item>To verify your email and keep your account secure.</Item>
        <Item>To let students contact property owners about listings.</Item>
        <Item>To let owners manage their own listings and the inquiries sent to them.</Item>
      </Section>

      <Section title="Who can see it">
        <Item>
          Property owners: your name, contact number, and email are shown on your listings to logged-in users only, never to
          guests.
        </Item>
        <Item>An inquiry you send is visible only to you and the owner of that listing.</Item>
        <Item>Supabase processes sign-in, stores account and listing data, and stores listing photos. Verification emails are sent to the address you provide.</Item>
      </Section>

      <Section title="Terms">
        <Item>Give accurate information, and keep your contact number current.</Item>
        <Item>Owners may list only places they are allowed to rent out, with honest details and availability.</Item>
        <Item>
          Tinir helps students and owners find each other. It does not handle rent, deposits, or contracts; those are
          agreed directly between students and owners.
        </Item>
      </Section>

      <ThemedText type="caption" themeColor="textSecondary">
        Tinir aims to follow the Philippine Data Privacy Act of 2012 (RA 10173) by collecting only what it needs. This notice
        is not a claim of legal certification.
      </ThemedText>
    </AuthScreen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="section" accessibilityRole="header">{title}</ThemedText>
      {children}
    </View>
  );
}

function Item({ children }: { children: ReactNode }) {
  return (
    <View style={styles.item}>
      <ThemedText themeColor="textSecondary" aria-hidden>•</ThemedText>
      <ThemedText style={styles.itemText}>{children}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  item: { flexDirection: 'row', gap: Spacing.two },
  itemText: { flex: 1 },
});
