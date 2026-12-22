import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, TextField } from '@/components/form';
import { ActionBar as BottomBar } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Sheet } from '@/components/ui/sheet';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useViewer } from '@/lib/viewer-provider';
import { inquiries } from '@/services/backend';
import type { Listing } from '@/services/contracts';
import { QUESTION_MAX, sendFailure, validateQuestion } from '@/services/inquiry';
import { priceLabel } from '@/services/listing-format';
import { withReturnPath } from '@/services/return-path';

export type InquiryKind = 'interest' | 'question';

/**
 * The bar at the bottom of a listing with its two inquiry entry points, "Ask" and "I'm interested" (FR2,
 * FR7). Verified students send from here. Guests get one log-in action that returns them to this listing
 * without sending anything; unverified accounts are sent to verify. Owners answer inquiries elsewhere, so they
 * get no bar. The server rejects the same requests on its own.
 */
export function InquiryBar({ listing, notify, panel }: {
  listing: Listing; notify: (message: string) => void;
  /** Draw as a card in the listing's side column on wide screens instead of a bar along the bottom. */
  panel?: boolean;
}) {
  const { viewer, reload } = useViewer();
  const ActionBar = panel ? Panel : Bar;
  const here = `/listing/${listing.id}` as Href;

  if (viewer.kind === 'loading') return null;
  if (viewer.kind === 'member' && viewer.profile.role === 'owner') return null;
  if (viewer.kind === 'unknown') {
    return (
      <ActionBar>
        <View style={styles.barRow}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.copy}>{viewer.message}</ThemedText>
          <Button compact variant="secondary" label="Try again" onPress={reload} />
        </View>
      </ActionBar>
    );
  }
  if (viewer.kind === 'guest') {
    return (
      <ActionBar>
        <View style={styles.barRow}>
          <ThemedText type="caption" themeColor="textSecondary" style={styles.copy}>
            Log in as a student to save, ask, or see the owner’s contact details.
          </ThemedText>
          <Button compact label="Log in" onPress={() => router.push(withReturnPath('/auth/login', here))} />
        </View>
      </ActionBar>
    );
  }
  if (!viewer.profile.email_verified) {
    return (
      <ActionBar>
        <View style={styles.barRow}>
          <ThemedText type="caption" themeColor="textSecondary" style={styles.copy}>Verify your email to contact owners.</ThemedText>
          <Button compact variant="secondary" label="Go to account" onPress={() => router.push('/account')} />
        </View>
      </ActionBar>
    );
  }
  return <StudentBar listing={listing} notify={notify} panel={panel} />;
}

function Bar({ children }: { children: ReactNode }) {
  return <BottomBar>{children}</BottomBar>;
}

function Panel({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.panel, { borderColor: theme.border, backgroundColor: theme.background }]}>{children}</View>;
}

/**
 * A verified student confirms interest or writes a question in a sheet (FR7). A failed send keeps the typed
 * question; repeated interest is deduplicated by the server, which records the inquiry as Pending.
 */
function StudentBar({ listing, notify, panel }: { listing: Listing; notify: (message: string) => void; panel?: boolean }) {
  const ActionBar = panel ? Panel : Bar;
  const [open, setOpen] = useState<InquiryKind | null>(null);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<InquiryKind | null>(null);
  const shown = listing.price_visible && typeof listing.price_amount === 'number';
  const [amount, period] = shown ? priceLabel(listing).split(' / ') : [priceLabel(listing), ''];

  const close = () => { setOpen(null); setFieldError(undefined); setSendError(null); };

  const send = async (kind: InquiryKind) => {
    if (sending) return;
    let message: string | undefined;
    if (kind === 'question') {
      const checked = validateQuestion(draft);
      if (!checked.ok) { setFieldError(checked.error); return; }
      message = checked.value;
    }
    setSendError(null);
    setSending(true);
    try {
      await inquiries.send(listing.id, kind, message);
      if (kind === 'question') setDraft('');
      setSent(kind);
      setOpen(null);
      notify(kind === 'interest' ? 'Interest sent to the owner' : 'Question sent to the owner');
    } catch (error) {
      setSendError(sendFailure(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <ActionBar>
        <View style={styles.barRow}>
          {sent ? (
            <View style={styles.summary}>
              <ThemedText type="smallBold">{sent === 'interest' ? 'Interest sent' : 'Question sent'}</ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">Pending. An accepted inquiry doesn’t reserve a room.</ThemedText>
            </View>
          ) : panel ? null : (
            <View style={styles.summary}>
              <ThemedText type="section">{amount}</ThemedText>
              {period ? <ThemedText type="caption" themeColor="textSecondary">per {period}</ThemedText> : null}
            </View>
          )}
          <View style={[styles.actions, panel && styles.stacked]}>
            {sent ? (
              <Button compact={!panel} variant="secondary" label="View inquiries" onPress={() => router.navigate('/inquiries')} />
            ) : panel ? (
              <>
                <Button label="I’m interested" icon="check" onPress={() => setOpen('interest')} />
                <Button variant="secondary" label="Ask the owner" icon="inquiries" onPress={() => setOpen('question')} />
              </>
            ) : (
              <>
                <Button compact variant="secondary" label="Ask" accessibilityLabel="Ask the owner a question" onPress={() => setOpen('question')} />
                <Button compact label="I’m interested" onPress={() => setOpen('interest')} />
              </>
            )}
          </View>
        </View>
      </ActionBar>

      <Sheet visible={open === 'question'} title="Ask the owner" onClose={close} busy={sending}
        footer={(
          <>
            <View style={styles.flex}><Button variant="secondary" label="Cancel" onPress={close} disabled={sending} /></View>
            <View style={styles.flex}><Button label="Send question" busy={sending} onPress={() => void send('question')} /></View>
          </>
        )}>
        <ThemedText type="small" themeColor="textSecondary">About: {listing.title}</ThemedText>
        {/* Read-only while sending, so nothing typed after tapping Send is cleared by the success handler. */}
        <TextField label="Your question" value={draft} multiline maxLength={QUESTION_MAX} error={fieldError ?? sendError ?? undefined}
          editable={!sending} placeholder="e.g. Is water included in the rent?"
          hint={`${draft.length.toLocaleString('en-PH')} / ${QUESTION_MAX.toLocaleString('en-PH')}`}
          onChangeText={(value) => { setDraft(value); setFieldError(undefined); }} />
      </Sheet>

      <Sheet visible={open === 'interest'} title="Tell the owner you’re interested?" onClose={close} busy={sending}
        footer={(
          <>
            <View style={styles.flex}><Button variant="secondary" label="Cancel" onPress={close} disabled={sending} /></View>
            <View style={styles.flex}><Button label="Send interest" busy={sending} onPress={() => void send('interest')} /></View>
          </>
        )}>
        <ThemedText themeColor="textSecondary">
          The owner of “{listing.title}” sees your interest under Inquiries and can accept or reject it. Accepting doesn’t
          reserve a room.
        </ThemedText>
        {sendError ? <ThemedText type="caption" themeColor="danger" accessibilityLiveRegion="polite">{sendError}</ThemedText> : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  barRow: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  copy: { flexGrow: 1, flexShrink: 1, minWidth: 160 },
  summary: { flexGrow: 1, flexShrink: 1, minWidth: 120 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  stacked: { width: '100%', flexWrap: 'nowrap', flexDirection: 'column', alignItems: 'stretch' },
  panel: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
});
