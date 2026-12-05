import { Link, router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Notice } from '@/components/form';
import { PagedList } from '@/components/paged-list';
import { RoleGate } from '@/components/role-gate';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { usePagedFeed } from '@/hooks/use-listing-feed';
import { listings, reminders } from '@/services/backend';
import type { PageRequest, Reminder } from '@/services/contracts';
import { backendError } from '@/services/errors';

async function getReminderPage(page: PageRequest) {
  const result = await reminders.list(page);
  const items = result.items.map((item) => ({ ...item, id: `${item.listing_id}:${item.semester_id}` }));
  return { ...result, items };
}

export default function AvailabilityRemindersScreen() {
  return <RoleGate area="my-listings">{(profile) => <OwnerReminders key={profile.id} />}</RoleGate>;
}

function OwnerReminders() {
  const feed = usePagedFeed(getReminderPage, { refreshOnFocus: true });
  const confirming = useRef(false);
  const [busyListing, setBusyListing] = useState<string | null>(null);
  const [confirmedAt, setConfirmedAt] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; message: string } | null>(null);

  async function reconfirm(reminder: Reminder) {
    if (confirming.current) return;
    confirming.current = true;
    setBusyListing(reminder.listing_id);
    setFeedback(null);
    try {
      const listing = await listings.reconfirm(reminder.listing_id);
      // The previous page can still be visible when refreshing fails.
      const time = Date.parse(listing.last_confirmed_at ?? reminder.created_at);
      setConfirmedAt((previous) => ({ ...previous, [listing.id]: time }));
      setFeedback({ tone: 'success', message: `Availability confirmed for ${reminder.title}.` });
      await feed.refresh();
    } catch (error) {
      setFeedback({ tone: 'error', message: `Couldn’t confirm availability. ${backendError(error).error.message}` });
    } finally {
      confirming.current = false;
      setBusyListing(null);
    }
  }

  const items = feed.items.filter((item) => {
    const confirmed = confirmedAt[item.listing_id];
    return confirmed === undefined || Date.parse(item.created_at) > confirmed;
  });

  return (
    <PagedList
      feed={{ ...feed, items }}
      noun="reminders"
      empty={{ title: 'No availability reminders', body: 'Listings that need confirmation for the current semester appear here.' }}
      header={(
        <>
          <View style={styles.back}>
            <Button variant="secondary" label="Back to My listings"
              onPress={() => router.canGoBack() ? router.back() : router.replace('/my-listings')} />
          </View>
          <ThemedText type="subtitle" accessibilityRole="header">Availability reminders</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">Review each listing before confirming its current availability.</ThemedText>
          {feedback && <Notice tone={feedback.tone}>{feedback.message}</Notice>}
        </>
      )}
      renderItem={(item) => (
        <ThemedView type="backgroundElement" style={styles.reminder}>
          <Link href={{ pathname: '/listing/[id]', params: { id: item.listing_id } }} style={styles.listingLink}>
            <ThemedText type="linkPrimary">{item.title}</ThemedText>
          </Link>
          <Button label={`Confirm availability for ${item.title}`} busy={item.listing_id === busyListing}
            disabled={busyListing !== null} onPress={() => { void reconfirm(item); }} />
        </ThemedView>
      )}
    />
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start' },
  reminder: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  listingLink: { minHeight: 44, paddingVertical: Spacing.two },
});
