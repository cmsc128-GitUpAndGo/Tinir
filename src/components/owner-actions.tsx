import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Notice } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { listings } from '@/services/backend';
import type { ManagedListing } from '@/services/contracts';
import { backendError } from '@/services/errors';
import { canArchive, canEdit, isDraft } from '@/services/listing-edit';
import { markListingsChanged, takeListingNotice } from '@/services/listing-changes';
import { formatDate } from '@/services/listing-format';

/**
 * Management controls for one of the owner's listings (FR10): when it was last updated, edit, a one-tap
 * Available/Full switch, and archive. The server checks ownership on every call (NFR5); these controls
 * only decide what is worth offering. `onChanged` reloads the list so it shows what the server now holds.
 */
export function OwnerActions({ listing, onChanged }: { listing: ManagedListing; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Coming back from the edit screen shows what was just saved.
  useFocusEffect(useCallback(() => {
    const notice = takeListingNotice(listing.id);
    if (notice) setMessage({ tone: 'success', text: notice });
  }, [listing.id]));

  const run = async (work: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      markListingsChanged();
      setMessage({ tone: 'success', text: success });
      setConfirming(false);
      onChanged();
    } catch (error) {
      setMessage({ tone: 'error', text: `${failure} ${backendError(error).error.message}` });
    } finally {
      setBusy(false);
    }
  };

  const full = listing.availability_status === 'full';
  const updated = formatDate(listing.updated_at);
  const editable = canEdit(listing);
  const archivable = canArchive(listing);
  const draft = isDraft(listing);

  return (
    <View style={styles.group}>
      {updated ? <ThemedText type="small" themeColor="textSecondary">Last updated {updated}</ThemedText> : null}
      {message && <View accessibilityLiveRegion="polite"><Notice tone={message.tone}>{message.text}</Notice></View>}
      {(editable || archivable) && !confirming && (
        <View style={styles.row}>
          {editable && (
            <View style={styles.action}>
              <Button variant={draft ? 'primary' : 'secondary'} label={draft ? 'Continue editing' : 'Edit'} disabled={busy} onPress={() => router.push(`/my-listings/${listing.id}`)} />
            </View>
          )}
          {editable && !draft && (
            <View style={styles.action}>
              <Button variant="secondary" label={full ? 'Mark as available' : 'Mark as full'} busy={busy}
                onPress={() => run(() => listings.update(listing.id, { availability_status: full ? 'available' : 'full' }),
                  full ? 'Marked as available.' : 'Marked as full.', 'Couldn’t change availability.')} />
            </View>
          )}
          {archivable && (
            <View style={styles.action}>
              <Button variant="secondary" label="Archive" disabled={busy} onPress={() => { setMessage(null); setConfirming(true); }} />
            </View>
          )}
        </View>
      )}
      {archivable && confirming && (
        <View style={styles.group} accessibilityRole="alert">
          {/* One string, not text mixed with {title}: Notice only styles a single string child. */}
          <Notice tone="error">
            {draft
              ? `Archive the draft “${listing.title}”? It will be cleared from your active listings. An archived listing can’t be edited or published.`
              : `Archive “${listing.title}”? Students will no longer see it, including in their saved listings. An archived listing can’t be edited or shown again.`}
          </Notice>
          <View style={styles.row}>
            <View style={styles.action}>
              <Button label="Yes, archive it" busy={busy} onPress={() => run(() => listings.archive(listing.id), 'Listing archived.', 'Couldn’t archive the listing.')} />
            </View>
            <View style={styles.action}>
              <Button variant="secondary" label="Keep it" disabled={busy} onPress={() => setConfirming(false)} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  action: { minWidth: 140, flexGrow: 1 },
});
