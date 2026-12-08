import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View, type SwitchProps } from 'react-native';

import { Button, Notice, Tabs } from '@/components/form';
import { PagedList } from '@/components/paged-list';
import { RoleGate } from '@/components/role-gate';
import { ScreenTitle } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { useToast } from '@/components/ui/toast';
import { Radius, Spacing } from '@/constants/theme';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
import { usePagedFeed } from '@/hooks/use-listing-feed';
import { usePhotoUrl } from '@/hooks/use-photo-url';
import { useTheme } from '@/hooks/use-theme';
import { listings, reminders } from '@/services/backend';
import type { ManagedListing } from '@/services/contracts';
import { backendError } from '@/services/errors';
import { markListingsChanged } from '@/services/listing-changes';
import { listingTabs, manageSummary } from '@/services/owner-listings';

/** Owner-only (FR5). The server returns only listings the caller owns, including drafts and archived ones. */
export default function MyListingsScreen() {
  return <RoleGate area="my-listings">{(profile) => <OwnListings key={profile.id} />}</RoleGate>;
}

type Tab = 'published' | 'unpublished';

const EMPTY: Record<Tab | 'none', { title: string; body: string }> = {
  none: { title: 'Add your first place', body: 'It takes about five minutes: the basics, where it is, the price, and a few photos.' },
  published: { title: 'Nothing published yet', body: 'Finish a draft or add a new place so students can find it.' },
  unpublished: { title: 'Nothing here', body: 'Places you save to finish later, or take down, wait here.' },
};

const WEB_SWITCH_PROPS = Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as Partial<SwitchProps>) : undefined;

/**
 * FR10: the owner's listings in two tabs. Published ones carry their open/full switch; Unpublished holds drafts
 * first, then listings taken down. Tapping a row opens it to edit.
 */
function OwnListings() {
  const feed = usePagedFeed(listings.own);
  const chrome = useChromeInsets();
  const { toast, show } = useToast(chrome.bottom);
  const [tab, setTab] = useState<Tab>('published');
  const [changed, setChanged] = useState<Record<string, ManagedListing>>({});
  const [updatingIds, setUpdatingIds] = useState<ReadonlySet<string>>(() => new Set());
  // Coming back from a form shows what was just saved. The first focus is the initial load.
  const focused = useRef(false);
  const { refresh } = feed;
  useFocusEffect(useCallback(() => {
    if (focused.current) { setChanged({}); refresh(); }
    focused.current = true;
  }, [refresh]));

  const prevStatus = useRef(feed.status);
  useEffect(() => {
    const was = prevStatus.current;
    prevStatus.current = feed.status;
    if ((was === 'refreshing' || was === 'revalidating') && feed.status === 'ready') {
      setChanged({});
    }
  }, [feed.status]);

  const all = feed.items.map((item) => changed[item.id] ?? item);
  const { published, unpublished } = listingTabs(all);
  const items = tab === 'published' ? published : unpublished;
  const none = feed.status !== 'loading' && all.length === 0;

  const setAvailable = async (listing: ManagedListing, available: boolean) => {
    if (updatingIds.has(listing.id)) return;
    setUpdatingIds((current) => new Set(current).add(listing.id));
    const availability_status = available ? 'available' : 'full';
    setChanged((current) => ({ ...current, [listing.id]: { ...listing, availability_status } }));
    try {
      const updated = await listings.update(listing.id, { availability_status });
      setChanged((current) => ({ ...current, [listing.id]: updated }));
      // Browse stays open behind this tab; it reloads when the owner returns to it.
      markListingsChanged();
      show({ message: `${listing.title} is now ${available ? 'open' : 'marked full'}` });
    } catch (error) {
      setChanged((current) => ({ ...current, [listing.id]: listing }));
      show({ message: `Couldn’t update availability. ${backendError(error).error.message}` });
    } finally {
      setUpdatingIds((current) => {
        const next = new Set(current);
        next.delete(listing.id);
        return next;
      });
    }
  };

  const empty = none ? EMPTY.none : EMPTY[tab];
  return (
    <PagedList
      pageTitle="My listings"
      feed={{ ...feed, items }}
      noun={tab === 'published' ? ['published listing', 'published listings'] : ['unpublished listing', 'unpublished listings']}
      renderItem={(item) => <ManageRow listing={item} updating={updatingIds.has(item.id)} onAvailable={(value) => void setAvailable(item, value)} />}
      empty={{
        icon: 'listings',
        ...empty,
        action: tab === 'published' || none ? { label: 'New listing', onPress: () => router.push('/my-listings/new') } : undefined,
      }}
      header={(
        <>
          <ScreenTitle title="My listings"
            action={<Button compact icon="add" label="New" accessibilityLabel="New listing" onPress={() => router.push('/my-listings/new')} />} />
          <ReminderBanner />
          {!none ? (
            <Tabs label="My listings" value={tab} onChange={setTab} options={[
              { value: 'published', label: 'Published', count: feed.hasMore ? undefined : published.length },
              { value: 'unpublished', label: 'Unpublished', count: feed.hasMore ? undefined : unpublished.length },
            ]} />
          ) : null}
        </>
      )}
      overlay={toast}
    />
  );
}

/** Semester reminders (PRD F7.6): owners confirm their published listings are still open. */
function ReminderBanner() {
  const [count, setCount] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    void reminders.list({ page_size: 50 }).then((page) => {
      if (active) setCount(page.items.length);
    }).catch(() => {
      if (active) setCount(0);
    });
    return () => { active = false; };
  }, []));
  if (!count) return null;
  return (
    <Notice tone="warning" title="Confirm your listings for this semester">
      <ThemedText type="small">
        {count === 1 ? '1 listing needs' : `${count} listings need`} a quick check that it’s still open.
      </ThemedText>
      <View style={styles.inline}><Button compact variant="secondary" label="Review" onPress={() => router.push('/my-listings/reminders')} /></View>
    </Notice>
  );
}

function ManageRow({ listing, updating, onAvailable }: { listing: ManagedListing; updating: boolean; onAvailable: (available: boolean) => void }) {
  const theme = useTheme();
  const cover = [...listing.photos].sort((a, b) => a.sort_order - b.sort_order)[0];
  const { url } = usePhotoUrl(cover?.id);
  const editable = listing.status !== 'archived';
  const open = listing.availability_status === 'available';
  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable accessibilityRole={editable ? 'button' : 'text'} disabled={!editable}
        accessibilityLabel={`${listing.title}. ${manageSummary(listing)}`} accessibilityHint={editable ? 'Opens the listing to edit' : undefined}
        onPress={() => router.push({ pathname: '/my-listings/[id]', params: { id: listing.id } })}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
        <View style={[styles.thumb, { backgroundColor: theme.backgroundElement }]}>
          {url ? <Image source={{ uri: url, cacheKey: `listing-photo-${cover!.id}` }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
            : <Icon name="photo" size={18} color="textSecondary" />}
        </View>
        <View style={styles.flex}>
          <ThemedText type="smallBold" numberOfLines={1}>{listing.title}</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>{manageSummary(listing)}</ThemedText>
        </View>
      </Pressable>
      {listing.status === 'published' ? (
        <View style={styles.toggle}>
          <Switch value={open} disabled={updating} onValueChange={onAvailable} accessibilityLabel={`${listing.title} is open for new tenants`}
            trackColor={{ true: theme.success, false: theme.backgroundSelected }} thumbColor="#FFFFFF" {...WEB_SWITCH_PROPS} />
          <ThemedText type="caption" themeColor="textSecondary">{open ? 'Open' : 'Full'}</ThemedText>
        </View>
      ) : editable ? <Icon name="forward" size={18} color="textSecondary" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  inline: { alignSelf: 'flex-start', marginTop: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56 },
  pressed: { opacity: 0.7 },
  thumb: { width: 56, height: 56, borderRadius: Radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  toggle: { alignItems: 'center', gap: 2, minWidth: 52 },
});
