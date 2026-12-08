import { Link, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FilterChip } from '@/components/filter-chip';
import { Button, IconButton, Notice, Segmented } from '@/components/form';
import { PagedList } from '@/components/paged-list';
import { RoleGate } from '@/components/role-gate';
import { ScreenTitle } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { StatusPill } from '@/components/ui/parts';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { Spacing } from '@/constants/theme';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
import { useFeedOverrides } from '@/hooks/use-feed-overrides';
import { usePagedFeed } from '@/hooks/use-listing-feed';
import { useTheme } from '@/hooks/use-theme';
import { inquiries, listings } from '@/services/backend';
import type { Decision, Inquiry, ManagedListing, PageRequest } from '@/services/contracts';
import { backendError } from '@/services/errors';
import { decisionLabel, inquiryFeedKey, inquiryTimeline } from '@/services/inquiry';
import { formatDate } from '@/services/listing-format';

/** Students see inquiries they sent (FR8); owners see inquiries on their own listings and decide them (FR11). */
export default function InquiriesScreen() {
  return (
    <RoleGate area="inquiries">
      {(profile) => profile.role === 'owner'
        ? <OwnerInquiries key={inquiryFeedKey(profile)} />
        : <StudentInquiries key={inquiryFeedKey(profile)} />}
    </RoleGate>
  );
}

const kindLabel = (inquiry: Pick<Inquiry, 'type'>) => (inquiry.type === 'interest' ? 'Interested' : 'Question');

function StudentInquiries() {
  // Recheck stored decisions when returning to the screen, preserving the loaded pages.
  const feed = usePagedFeed(inquiries.sent, { refreshOnFocus: true });
  return (
    <PagedList
      pageTitle="Inquiries"
      feed={feed}
      noun={['inquiry', 'inquiries']}
      renderItem={(item) => <StudentRow inquiry={item} />}
      empty={{
        icon: 'inquiries',
        title: 'No inquiries yet',
        body: 'Ask an owner a question or tell them you’re interested from any listing.',
        action: { label: 'Browse places', onPress: () => router.navigate('/') },
      }}
      header={(
        <>
          <ScreenTitle title="Inquiries" subtitle="Sent to property owners"
            action={<IconButton icon="refresh" label="Refresh inquiries" onPress={feed.refresh} disabled={feed.status !== 'ready' && feed.status !== 'error'} />} />
          <Notice tone="info">Accepted means the owner is open to it. It doesn’t confirm a room or booking.</Notice>
        </>
      )}
    />
  );
}

function KindIcon({ inquiry }: { inquiry: Pick<Inquiry, 'type'> }) {
  const theme = useTheme();
  return (
    <View style={[styles.kind, { backgroundColor: theme.backgroundElement }]}>
      <Icon name={inquiry.type === 'interest' ? 'saved' : 'inquiries'} size={18} color="primary" />
    </View>
  );
}

function StudentRow({ inquiry }: { inquiry: Inquiry }) {
  const theme = useTheme();
  const title = inquiry.listing_title ?? 'Listing';
  return (
    <Link href={{ pathname: '/listing/[id]', params: { id: inquiry.listing_id } }} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={`${title}. ${kindLabel(inquiry)}, ${decisionLabel(inquiry.status)}. ${inquiryTimeline(inquiry)}`}
        accessibilityHint="Opens the listing" style={({ pressed }) => pressed && styles.pressed}>
        {/* The row layout sits on an inner view: Link's child keeps its own style on web. */}
        <View style={[styles.row, { borderColor: theme.border }]}>
          <KindIcon inquiry={inquiry} />
          <View style={styles.flex}>
            <ThemedText type="smallBold" numberOfLines={1}>{title}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">{kindLabel(inquiry)} · {inquiryTimeline(inquiry)}</ThemedText>
            {inquiry.message ? <ThemedText type="small" numberOfLines={2} style={styles.message}>{inquiry.message}</ThemedText> : null}
          </View>
          <StatusPill status={inquiry.status} />
        </View>
      </Pressable>
    </Link>
  );
}

const STATUSES: { value: Decision; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Rejected' },
];

function OwnerInquiries() {
  const [status, setStatus] = useState<Decision>('pending');
  const [listingId, setListingId] = useState<string | null>(null);
  const ownerListings = usePagedFeed(listings.own, { refreshOnFocus: true });

  return (
    <OwnerList
      key={`${status}:${listingId ?? 'all'}`}
      status={status}
      onStatus={setStatus}
      listingId={listingId}
      onListingId={setListingId}
      ownerListings={ownerListings}
    />
  );
}

/** Owners see one decision at a time, newest first, and open an inquiry to accept or reject it (FR11). */
function OwnerList({ status, onStatus, listingId, onListingId, ownerListings }: {
  status: Decision;
  onStatus: (status: Decision) => void;
  listingId: string | null;
  onListingId: (id: string | null) => void;
  ownerListings: ReturnType<typeof usePagedFeed<ManagedListing>>;
}) {
  const fetchPage = useCallback(
    (page: PageRequest) => inquiries.received({ ...page, status, listing_id: listingId ?? undefined }),
    [status, listingId],
  );
  const feed = usePagedFeed(fetchPage, { refreshOnFocus: true });
  const chrome = useChromeInsets();
  const { toast, show } = useToast(chrome.bottom);
  const { getOverride, setOverride } = useFeedOverrides<Inquiry>(feed);
  const [open, setOpen] = useState<Inquiry | null>(null);
  const items = feed.items.map((item) => getOverride(item.id) ?? item).filter((item) => item.status === status);

  const loadedRef = useRef(feed.items);
  useEffect(() => {
    loadedRef.current = feed.items;
  }, [feed.items]);

  const onChange = useCallback((response: Inquiry) => {
    // The update response is the bare inquiry, without the listing title the list joined in, so keep that.
    setOverride(response.id, (previous) => {
      const base = previous ?? loadedRef.current.find((item) => item.id === response.id);
      return { ...base, ...response, listing_title: response.listing_title ?? base?.listing_title };
    });
    if (response.status !== status) {
      setOpen(null);
      show({ message: `Marked ${decisionLabel(response.status)}` });
    } else {
      setOpen((current) => {
        if (!current || current.id !== response.id) return current;
        return { ...current, ...response, listing_title: response.listing_title ?? current.listing_title };
      });
    }
  }, [status, show, setOverride]);

  const onMarkRead = useCallback((response: Inquiry) => {
    if (!response.read_at) return;
    const readAt = response.read_at;
    setOverride(response.id, (previous) => {
      const base = previous ?? loadedRef.current.find((item) => item.id === response.id);
      return base ? { ...base, read_at: readAt } : undefined;
    });
    setOpen((current) => (current && current.id === response.id ? { ...current, read_at: readAt } : current));
  }, [setOverride]);

  const showListingFilter = ownerListings.items.length > 1 || listingId !== null;

  return (
    <>
      <PagedList
        pageTitle="Inquiries"
        feed={{ ...feed, items }}
        noun={[`${status} inquiry`, `${status} inquiries`]}
        renderItem={(item) => <OwnerRow inquiry={item} onPress={() => setOpen(item)} />}
        empty={{
          icon: 'inquiries',
          title: listingId
            ? `No ${status} inquiries for this listing`
            : status === 'pending' ? 'You’re all caught up' : `No ${status} inquiries`,
          body: listingId
            ? 'Try another listing or view inquiries across all your listings.'
            : status === 'pending' ? 'New questions and interest from students on your listings appear here.' : 'Inquiries you decide move here.',
          action: listingId ? { label: 'Show all listings', onPress: () => onListingId(null) } : undefined,
        }}
        header={(
          <>
            <ScreenTitle title="Inquiries" subtitle="Received on your listings"
              action={<IconButton icon="refresh" label="Refresh inquiries" onPress={feed.refresh} disabled={feed.status !== 'ready' && feed.status !== 'error'} />} />
            <Segmented label="Show" options={STATUSES} value={status} onChange={onStatus} />
            {showListingFilter ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}
                accessibilityRole="radiogroup" accessibilityLabel="Filter by listing">
                <FilterChip role="radio" label="All listings" selected={listingId === null} onPress={() => onListingId(null)} />
                {ownerListings.items.map((item) => (
                  <FilterChip key={item.id} role="radio" label={item.title} selected={listingId === item.id} onPress={() => onListingId(item.id)} />
                ))}
              </ScrollView>
            ) : null}
            {ownerListings.status === 'ready' && ownerListings.hasMore ? (
              <View style={styles.filterRow}>
                <Button compact variant="secondary" label="Load more listings" onPress={ownerListings.loadMore} />
              </View>
            ) : null}
            {ownerListings.status === 'loading-more' ? (
              <ThemedText type="small" accessibilityLiveRegion="polite">Loading more listings…</ThemedText>
            ) : null}
            {ownerListings.status === 'error' ? (
              <Notice tone="error" title="Couldn’t load listing filters">
                <ThemedText type="small">{ownerListings.error}</ThemedText>
                <View style={styles.filterRow}>
                  <Button compact variant="secondary" label="Retry listing filters" onPress={ownerListings.retry} />
                </View>
              </Notice>
            ) : null}
          </>
        )}
        overlay={toast}
      />
      {open ? <InquirySheet inquiry={open} onClose={() => setOpen(null)} onChange={onChange} onMarkRead={onMarkRead} /> : null}
    </>
  );
}

function OwnerRow({ inquiry, onPress }: { inquiry: Inquiry; onPress: () => void }) {
  const theme = useTheme();
  const unread = !inquiry.read_at;
  const title = inquiry.listing_title ?? 'Listing';
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      accessibilityLabel={`${unread ? 'New. ' : ''}${kindLabel(inquiry)} about ${title}. ${inquiry.message ?? ''} Sent ${formatDate(inquiry.created_at)}.`}
      accessibilityHint="Opens the inquiry" style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed && styles.pressed]}>
      <KindIcon inquiry={inquiry} />
      <View style={styles.flex}>
        <View style={styles.titleRow}>
          {unread ? <View style={[styles.dot, { backgroundColor: theme.primary }]} /> : null}
          <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>{kindLabel(inquiry)} · {title}</ThemedText>
        </View>
        {inquiry.message ? <ThemedText type="small" numberOfLines={2} themeColor="textSecondary">{inquiry.message}</ThemedText> : null}
        <ThemedText type="caption" themeColor="textSecondary">{inquiryTimeline(inquiry)}</ThemedText>
      </View>
      <Icon name="forward" size={18} color="textSecondary" />
    </Pressable>
  );
}

/** One inquiry with Accept and Reject. A decided inquiry must go back to Pending before it changes again. */
function InquirySheet({ inquiry, onClose, onChange, onMarkRead }: {
  inquiry: Inquiry; onClose: () => void; onChange: (inquiry: Inquiry) => void; onMarkRead: (inquiry: Inquiry) => void;
}) {
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const marked = useRef<string | null>(null);
  const deciding = useRef(false);
  const unread = !inquiry.read_at;

  // Opening an unread inquiry marks it read once; a failure here only keeps the dot.
  useEffect(() => {
    if (!unread || marked.current === inquiry.id || deciding.current) return;
    let active = true;
    marked.current = inquiry.id;
    inquiries.update(inquiry.id, { mark_read: true })
      .then((response) => {
        if (active && !deciding.current) onMarkRead(response);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [inquiry.id, unread, onMarkRead]);

  const decide = async (status: Decision) => {
    deciding.current = true;
    setBusy(status);
    setError(null);
    try {
      onChange(await inquiries.update(inquiry.id, { status }));
    } catch (failure) {
      setError(backendError(failure).error.message);
    } finally {
      setBusy(null);
    }
  };

  const pending = inquiry.status === 'pending';
  return (
    <Sheet visible title={kindLabel(inquiry) === 'Question' ? 'Question' : 'Interest'} onClose={onClose} busy={busy !== null}
      footer={pending ? (
        <>
          <View style={styles.flex}><Button variant="secondary" label="Reject" busy={busy === 'rejected'} disabled={busy !== null} onPress={() => void decide('rejected')} /></View>
          <View style={styles.flex}><Button label="Accept" busy={busy === 'accepted'} disabled={busy !== null} onPress={() => void decide('accepted')} /></View>
        </>
      ) : (
        <View style={styles.flex}><Button variant="secondary" label="Move back to Pending" busy={busy === 'pending'} onPress={() => void decide('pending')} /></View>
      )}>
      <View style={styles.sheetHead}>
        <StatusPill status={inquiry.status} />
        <ThemedText type="caption" themeColor="textSecondary">{inquiryTimeline(inquiry)}</ThemedText>
      </View>
      <Link href={{ pathname: '/listing/[id]', params: { id: inquiry.listing_id } }} onPress={onClose}>
        <ThemedText type="linkPrimary">{inquiry.listing_title ?? 'View listing'}</ThemedText>
      </Link>
      <ThemedText selectable>
        {inquiry.message ?? 'A student said they’re interested in this place.'}
      </ThemedText>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <ThemedText type="caption" themeColor="textSecondary">
        {pending ? 'Accepting tells the student you’re open to it. It doesn’t reserve the room.' : 'Move it back to Pending to change your decision.'}
      </ThemedText>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.7 },
  kind: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  message: { marginTop: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  filterRow: { gap: Spacing.two, alignItems: 'center', paddingVertical: Spacing.one },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
});
