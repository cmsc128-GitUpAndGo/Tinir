import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Notice } from '@/components/form';
import { ListingCard } from '@/components/listing-card';
import { StatusHeader, STATUS_COLOR } from '@/components/listing-status';
import { OwnerActions } from '@/components/owner-actions';
import { PagedList } from '@/components/paged-list';
import { RoleGate } from '@/components/role-gate';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { usePagedFeed } from '@/hooks/use-listing-feed';
import { listings, reminders } from '@/services/backend';

/** Owner-only (FR5). The server returns only listings the caller owns, including drafts and archived ones. */
export default function MyListingsScreen() {
  return <RoleGate area="my-listings">{(profile) => <OwnListings key={profile.id} />}</RoleGate>;
}

function OwnListings() {
  // Coming back from the new-listing or edit screen reloads the list, like Saved and Inquiries do.
  const feed = usePagedFeed(listings.own, { refreshOnFocus: true });
  const { refresh } = feed;
  return (
    <PagedList
      feed={feed}
      grid
      noun="listings"
      renderItem={(item) => (
        // The coloured edge, the label and the dimmed card say the same thing three ways: Draft, Published or Archived.
        <View style={[styles.item, { borderLeftColor: STATUS_COLOR[item.status] }]}>
          <StatusHeader status={item.status} />
          {/* Only published listings have a public details page; drafts and archived ones are managed below (FR10). */}
          <View style={item.status === 'archived' ? styles.archived : undefined}>
            <ListingCard listing={item} link={item.status === 'published'} />
          </View>
          <OwnerActions listing={item} onChanged={refresh} />
        </View>
      )}
      empty={{ title: 'No listings yet', body: 'Listings you create appear here, including drafts you haven’t published.' }}
      header={(
        <>
          <View style={styles.header}>
            <ThemedText type="subtitle" accessibilityRole="header">My listings</ThemedText>
            <View style={styles.action}>
              <Button label="Create listing" onPress={() => router.push('/my-listings/new')} />
            </View>
          </View>
          <ReminderSummary />
        </>
      )}
    />
  );
}

function ReminderSummary() {
  const [hasReminders, setHasReminders] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    void reminders.list({ page_size: 1 }).then((page) => {
      if (active) setHasReminders(page.items.length > 0);
    }).catch(() => {
      if (active) setHasReminders(false);
    });
    return () => { active = false; };
  }, []));

  return (
    <>
      {hasReminders && <Notice>Some listings need their availability confirmed for this semester.</Notice>}
      <View style={styles.reminders}>
        <Button variant="secondary" label="Availability reminders" onPress={() => router.push('/my-listings/reminders')} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  item: { gap: Spacing.two, borderLeftWidth: 4, paddingLeft: Spacing.three },
  archived: { opacity: 0.6 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  action: { minWidth: 160 },
  reminders: { alignSelf: 'flex-start' },
});
