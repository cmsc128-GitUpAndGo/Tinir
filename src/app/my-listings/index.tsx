import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View, type SwitchProps } from 'react-native';

import { Button, Notice, Tabs } from '@/components/form';
import { PagedList } from '@/components/paged-list';
import { RoleGate } from '@/components/role-gate';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { useToast } from '@/components/ui/toast';
import { Radius, Spacing, WideContentWidth } from '@/constants/theme';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
import { useFeedOverrides } from '@/hooks/use-feed-overrides';
import { usePagedFeed } from '@/hooks/use-listing-feed';
import { usePhotoUrl } from '@/hooks/use-photo-url';
import { useTheme } from '@/hooks/use-theme';
import { inquiries, listings, reminders } from '@/services/backend';
import type { ManagedListing } from '@/services/contracts';
import { backendError } from '@/services/errors';
import { markListingsChanged } from '@/services/listing-changes';
import { listingTabs, manageSummary } from '@/services/owner-listings';

/** Owner-only (FR5). The server returns only listings the caller owns, including drafts and archived ones. */
export default function MyListingsScreen() {
  return <RoleGate area="my-listings">{(profile) => <OwnListings key={profile.id} name={profile.full_name} />}</RoleGate>;
}

type Tab = 'published' | 'unpublished';

const EMPTY: Record<Tab | 'none', { title: string; body: string }> = {
  none: { title: 'Add your first place', body: 'It takes about five minutes: the basics, where it is, the price, and a few photos.' },
  published: { title: 'Nothing published yet', body: 'Finish a draft or add a new place so students can find it.' },
  unpublished: { title: 'Nothing here', body: 'Places you save to finish later, or take down, wait here.' },
};

/** Pending inquiries counted on the dashboard; more than this shows as "50+". */
const PENDING_PAGE = 50;

const WEB_SWITCH_PROPS = Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as Partial<SwitchProps>) : undefined;

/**
 * FR10: the owner's listings in two tabs. Published ones carry their open/full switch; Unpublished holds drafts
 * first, then listings taken down. Tapping a row opens it to edit.
 */
function OwnListings({ name }: { name: string }) {
  const feed = usePagedFeed(listings.own);
  const chrome = useChromeInsets();
  const { toast, show } = useToast(chrome.bottom);
  const [tab, setTab] = useState<Tab>('published');
  const { getOverride, setOverride } = useFeedOverrides<ManagedListing>(feed);
  const [updatingIds, setUpdatingIds] = useState<ReadonlySet<string>>(() => new Set());
  // Coming back from a form shows what was just saved. The first focus is the initial load.
  const focused = useRef(false);
  const { refresh } = feed;
  useFocusEffect(useCallback(() => {
    if (focused.current) refresh();
    focused.current = true;
  }, [refresh]));

  const all = feed.items.map((item) => getOverride(item.id) ?? item);
  const { published, unpublished } = listingTabs(all);
  const items = tab === 'published' ? published : unpublished;
  const none = feed.status !== 'loading' && all.length === 0;

  const setAvailable = async (listing: ManagedListing, available: boolean) => {
    if (updatingIds.has(listing.id)) return;
    setUpdatingIds((current) => new Set(current).add(listing.id));
    const availability_status = available ? 'available' : 'full';
    setOverride(listing.id, () => ({ ...listing, availability_status }), true);
    try {
      const updated = await listings.update(listing.id, { availability_status });
      setOverride(listing.id, () => updated);
      // Browse stays open behind this tab; it reloads when the owner returns to it.
      markListingsChanged();
      show({ message: `${listing.title} is now ${available ? 'open' : 'marked full'}` });
    } catch (error) {
      setOverride(listing.id, () => listing);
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
      canvas
      width={WideContentWidth}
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
          <Welcome name={name} />
          <AddListingCard />
          <ReminderBanner />
          <Stats published={published.length} drafts={all.filter((item) => item.status === 'draft').length} complete={!feed.hasMore}
            loading={feed.status === 'loading'} onShow={setTab} />
          <ThemedText type="subtitle" accessibilityRole="header" style={styles.heading}>Your properties</ThemedText>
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

/** The wireframes' greeting: "Welcome back, Lucia!" */
function Welcome({ name }: { name: string }) {
  const first = name.trim().split(/\s+/)[0];
  return (
    <View style={styles.welcome}>
      <ThemedText type="title" themeColor="primary" accessibilityRole="header" style={styles.welcomeTitle}>
        {first ? `Welcome back, ${first}!` : 'Welcome back!'}
      </ThemedText>
      <ThemedText themeColor="textSecondary">Manage your properties and keep track of student inquiries all in one place.</ThemedText>
    </View>
  );
}

/** The dashed "Ready to add a listing?" call to action. */
function AddListingCard() {
  const theme = useTheme();
  return (
    <View style={[styles.addCard, { backgroundColor: theme.tint, borderColor: theme.primary }]}>
      <View style={[styles.addIcon, { backgroundColor: theme.primary }]}>
        <Icon name="add" size={26} color="onPrimary" />
      </View>
      <View style={styles.addText}>
        <ThemedText type="subtitle" themeColor="primary">Ready to add a listing?</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">The basics, where it is, the price, and a few photos. About five minutes.</ThemedText>
      </View>
      <Button icon="add" label="Add new listing" onPress={() => router.push('/my-listings/new')} />
    </View>
  );
}

/** Counts for the owner's listings and pending inquiries, each linking to where they're handled. */
function Stats({ published, drafts, complete, loading, onShow }: {
  published: number; drafts: number; complete: boolean; loading: boolean; onShow: (tab: Tab) => void;
}) {
  const [pending, setPending] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    void inquiries.received({ status: 'pending', page_size: PENDING_PAGE }).then((page) => {
      if (active) setPending(page.items.length);
    }).catch(() => {
      if (active) setPending(null);
    });
    return () => { active = false; };
  }, []));
  const count = (value: number) => (loading ? '–' : complete ? String(value) : `${value}+`);
  return (
    <View style={styles.stats}>
      <StatCard title="Published" value={count(published)} detail="Visible to students" action="View listings" onPress={() => onShow('published')} />
      <StatCard title="Pending inquiries" value={pending === null ? '–' : pending >= PENDING_PAGE ? `${PENDING_PAGE}+` : String(pending)}
        detail={pending ? 'Waiting for your answer' : 'No pending inquiries right now'} action="View inquiries"
        tone={pending ? 'warning' : undefined} onPress={() => router.navigate('/inquiries')} />
      <StatCard title="Drafts" value={count(drafts)} detail="Only you can see these" action="Finish a draft" onPress={() => onShow('unpublished')} />
    </View>
  );
}

function StatCard({ title, value, detail, action, onPress, tone }: {
  title: string; value: string; detail: string; action: string; onPress: () => void; tone?: 'warning';
}) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: theme.background, borderColor: theme.border, shadowColor: theme.text }]}>
      <ThemedText type="section">{title}</ThemedText>
      <ThemedText style={[styles.statValue, { color: tone ? theme.warning : theme.primary }]}>{value}</ThemedText>
      <ThemedText type="caption" themeColor="textSecondary">{detail}</ThemedText>
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.statLink, pressed && styles.pressed]}>
        <ThemedText type="smallBold" themeColor="primary" style={styles.underline}>{action}</ThemedText>
        <Icon name="arrowRight" size={16} color="primary" />
      </Pressable>
    </View>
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
  const status = STATUS[listing.status];
  return (
    <View style={[styles.row, { backgroundColor: theme.background, borderColor: theme.border }]}>
      <Pressable accessibilityRole={editable ? 'button' : 'text'} disabled={!editable}
        accessibilityLabel={`${listing.title}. ${status.label}. ${manageSummary(listing)}`} accessibilityHint={editable ? 'Opens the listing to edit' : undefined}
        onPress={() => router.push({ pathname: '/my-listings/[id]', params: { id: listing.id } })}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
        <View style={[styles.thumb, { backgroundColor: theme.backgroundElement }]}>
          {url ? <Image source={{ uri: url, cacheKey: `listing-photo-${cover!.id}` }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
            : <Icon name="photo" size={18} color="textSecondary" />}
        </View>
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <ThemedText type="section" numberOfLines={1} style={styles.shrink}>{listing.title}</ThemedText>
            <View style={[styles.status, { backgroundColor: status.tone === 'active' ? theme.accent : theme.backgroundSelected }]}>
              <ThemedText type="caption" themeColor={status.tone === 'active' ? 'primary' : status.tone === 'draft' ? 'warning' : 'textSecondary'} style={styles.bold}>
                {status.label}
              </ThemedText>
            </View>
          </View>
          <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>{manageSummary(listing)}</ThemedText>
          {editable ? <ThemedText type="caption" themeColor="primary" style={[styles.bold, styles.underline]}>Edit information</ThemedText> : null}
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

const STATUS: Record<ManagedListing['status'], { label: string; tone: 'active' | 'draft' | 'down' }> = {
  published: { label: 'Active', tone: 'active' },
  draft: { label: 'Draft', tone: 'draft' },
  archived: { label: 'Taken down', tone: 'down' },
};

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  shrink: { flexShrink: 1 },
  bold: { fontWeight: 700 },
  underline: { textDecorationLine: 'underline' },
  inline: { alignSelf: 'flex-start', marginTop: Spacing.one },
  welcome: { gap: Spacing.one },
  welcomeTitle: { fontSize: 34, lineHeight: 40, fontWeight: 800 },
  addCard: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three, padding: Spacing.four,
    borderRadius: Radius.card, borderWidth: 2, borderStyle: 'dashed',
  },
  addText: { flexGrow: 1, flexShrink: 1, flexBasis: 200, gap: 2 },
  addIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  stat: {
    flexGrow: 1, flexBasis: 220, borderWidth: 1, borderRadius: Radius.card, padding: Spacing.three, gap: 2,
    shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1,
  },
  statValue: { fontSize: 40, lineHeight: 48, fontWeight: 800 },
  statLink: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 44, alignSelf: 'flex-start', marginTop: Spacing.one },
  heading: { fontWeight: 800, marginTop: Spacing.two },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderWidth: 1, borderRadius: Radius.lg,
  },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 64 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  status: { paddingHorizontal: Spacing.two + 2, paddingVertical: 2, borderRadius: Radius.pill },
  pressed: { opacity: 0.7 },
  thumb: { width: 72, height: 72, borderRadius: Radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  toggle: { alignItems: 'center', gap: 2, minWidth: 52 },
});
