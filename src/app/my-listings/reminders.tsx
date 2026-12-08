import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Notice } from '@/components/form';
import { PagedList } from '@/components/paged-list';
import { RoleGate } from '@/components/role-gate';
import { AppHeader, goBack } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { usePagedFeed } from '@/hooks/use-listing-feed';
import { useTheme } from '@/hooks/use-theme';
import { listings, reminders } from '@/services/backend';
import type { PageRequest, Reminder } from '@/services/contracts';
import { backendError } from '@/services/errors';
import { formatDate } from '@/services/listing-format';

async function getReminderPage(page: PageRequest) {
  const result = await reminders.list(page);
  const items = result.items.map((item) => ({ ...item, id: `${item.listing_id}:${item.semester_id}` }));
  return { ...result, items };
}

export default function AvailabilityRemindersScreen() {
  return <RoleGate area="my-listings">{(profile) => <OwnerReminders key={profile.id} />}</RoleGate>;
}

/**
 * Semester check-in (PRD F7.6): owners confirm each published listing is still open, which updates the date
 * students see. A listing that has filled up is opened to edit instead.
 */
function OwnerReminders() {
  const feed = usePagedFeed(getReminderPage, { refreshOnFocus: true });
  const confirming = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmedAt, setConfirmedAt] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; message: string } | null>(null);

  async function reconfirm(batch: Reminder[]) {
    if (confirming.current || !batch.length) return;
    confirming.current = true;
    setBusy(batch.length > 1 ? 'all' : batch[0].listing_id);
    setFeedback(null);
    let done = 0;
    try {
      for (const reminder of batch) {
        const listing = await listings.reconfirm(reminder.listing_id);
        // The previous page can still be visible when refreshing fails.
        const time = Date.parse(listing.last_confirmed_at ?? reminder.created_at);
        setConfirmedAt((previous) => ({ ...previous, [listing.id]: time }));
        done += 1;
      }
      setFeedback({ tone: 'success', message: done === 1 ? `Confirmed “${batch[0].title}” for this semester.` : `Confirmed ${done} listings for this semester.` });
      await feed.refresh();
    } catch (error) {
      setFeedback({ tone: 'error', message: `${done ? `Confirmed ${done}, then stopped. ` : ''}Couldn’t confirm availability. ${backendError(error).error.message}` });
    } finally {
      confirming.current = false;
      setBusy(null);
    }
  }

  const items = feed.items.filter((item) => {
    const confirmed = confirmedAt[item.listing_id];
    return confirmed === undefined || Date.parse(item.created_at) > confirmed;
  });

  return (
    <PagedList
      pageTitle="Confirm for the semester"
      feed={{ ...feed, items }}
      noun={['reminder', 'reminders']}
      empty={{
        icon: 'calendar',
        title: 'All confirmed',
        body: 'Listings that need a check for the current semester appear here.',
        action: { label: 'Back to my listings', onPress: () => router.replace('/my-listings') },
      }}
      header={(
        <>
          <AppHeader title="Semester check-in" back={() => goBack('/my-listings')} backLabel="Back to my listings" />
          <ThemedText type="title" accessibilityRole="header">Still open this semester?</ThemedText>
          <ThemedText themeColor="textSecondary">
            Confirming updates the date students see on the listing. If a place has filled up, open it and set it to Full instead.
          </ThemedText>
          {feedback && <Notice tone={feedback.tone}>{feedback.message}</Notice>}
          {items.length > 1 ? (
            <Button label={`Confirm all ${items.length}`} busy={busy === 'all'} disabled={busy !== null} onPress={() => void reconfirm(items)} />
          ) : null}
        </>
      )}
      renderItem={(item) => <ReminderRow reminder={item} busy={busy} onConfirm={() => void reconfirm([item])} />}
    />
  );
}

function ReminderRow({ reminder, busy, onConfirm }: { reminder: Reminder; busy: string | null; onConfirm: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <View style={styles.flex}>
        <ThemedText type="smallBold" numberOfLines={2}>{reminder.title}</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">Reminder from {formatDate(reminder.created_at)}</ThemedText>
      </View>
      <View style={styles.actions}>
        <Button compact variant="secondary" label="Edit" accessibilityLabel={`Edit ${reminder.title}`} disabled={busy !== null}
          onPress={() => router.push({ pathname: '/my-listings/[id]', params: { id: reminder.listing_id } })} />
        <Button compact label="Confirm" accessibilityLabel={`Confirm ${reminder.title} is still open`}
          busy={busy === reminder.listing_id} disabled={busy !== null} onPress={onConfirm} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flexGrow: 1, flexShrink: 1, minWidth: 160, gap: 2 },
  row: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    rowGap: Spacing.two, columnGap: Spacing.three, paddingVertical: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
