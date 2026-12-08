import * as Linking from 'expo-linking';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { openBrowserAsync } from 'expo-web-browser';
import { ActivityIndicator, Linking as NativeLinking, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CampusDistance } from '@/components/campus-distance';
import { Fact, FactGrid } from '@/components/fact-grid';
import { Button, IconButton, Notice } from '@/components/form';
import { InquiryBar } from '@/components/inquiry-actions';
import { ListingBookmark } from '@/components/listing-bookmark';
import { PhotoGallery } from '@/components/photo-gallery';
import { AppHeader, goBack, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { EmptyState, ListRow } from '@/components/ui/parts';
import { useToast } from '@/components/ui/toast';
import { Spacing } from '@/constants/theme';
import { useChromeInsets, WEB_TOP_BAR_HEIGHT } from '@/hooks/use-chrome-insets';
import { useListingDetail } from '@/hooks/use-listing-detail';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/supabase/session-provider';
import { useViewer } from '@/lib/viewer-provider';
import type { ListingDetail } from '@/services/contracts';
import { formatDate, mapUrl, priceLabel, propertyTypeLabel } from '@/services/listing-format';

/**
 * Listing details (FR6). Guests see everything public; logged-in users also get the owner's contact details.
 * Hidden prices and guest contacts are left out by the server, not just hidden here (NFR8).
 */
export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  // Drop the prior detail and contact-link state when a viewer leaves or changes.
  return <ListingDetails key={`${id}:${session?.user.id ?? 'guest'}`} id={id} />;
}

function ListingDetails({ id }: { id: string | undefined }) {
  const { state, retry } = useListingDetail(id);
  const back = () => goBack('/');

  if (state.status === 'ready') return <ListingBody listing={state.listing} />;
  return (
    <Screen pageTitle="Listing" header={<AppHeader back={back} backLabel="Back to browsing" />}>
      <Stack.Screen options={{ title: 'Listing' }} />
      {state.status === 'loading' && (
        <View style={styles.message} accessibilityLiveRegion="polite">
          <ActivityIndicator accessibilityLabel="Loading listing" />
        </View>
      )}
      {state.status === 'unavailable' && (
        <EmptyState icon="home" title="This place isn’t listed anymore" body="The owner may have filled it or taken it down.">
          <Button label="Browse places" onPress={() => router.replace('/')} />
        </EmptyState>
      )}
      {state.status === 'error' && (
        <EmptyState icon="error" title="Couldn’t load this listing" body={state.message}>
          <Button variant="secondary" label="Try again" onPress={retry} />
        </EmptyState>
      )}
    </Screen>
  );
}

/** Opens a web page: a new tab on web, the in-app browser on native. */
async function openExternal(url: string) {
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener,noreferrer');
  else await openBrowserAsync(url);
}

async function share(listing: ListingDetail, notify: (message: string) => void) {
  const url = Linking.createURL(`/listing/${listing.id}`);
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav && typeof nav.share === 'function') {
      try {
        await nav.share({ title: listing.title, url });
        return;
      } catch (error) {
        if ((error as { name?: string } | null)?.name === 'AbortError') return;
      }
    }
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      try {
        await nav.clipboard.writeText(url);
        notify('Link copied');
        return;
      } catch {
        // Fall through to error toast.
      }
    }
    notify('Couldn’t share or copy this link.');
    return;
  }
  try {
    await Share.share(Platform.OS === 'ios' ? { url, message: listing.title } : { message: `${listing.title} ${url}`, title: listing.title });
  } catch (error) {
    if (error instanceof Error && /dismiss|cancel/i.test(error.message)) return;
    notify('Couldn’t share this listing right now.');
  }
}

function ListingBody({ listing }: { listing: ListingDetail }) {
  const insets = useSafeAreaInsets();
  const chrome = useChromeInsets();
  const { viewer } = useViewer();
  const hasInquiryBar = viewer.kind !== 'loading' && !(viewer.kind === 'member' && viewer.profile.role === 'owner');
  const { toast, show } = useToast(0);
  const notify = useCallback((message: string, undo?: () => void) => show({ message, action: undo ? { label: 'Undo', onPress: undo } : undefined }), [show]);
  // On wide web the tab bar sits over the top of the page, so the photo starts below it.
  const underTopBar = Platform.OS === 'web' && chrome.top === WEB_TOP_BAR_HEIGHT;
  const overlayTop = underTopBar ? Spacing.two : insets.top + Spacing.two;
  const full = listing.availability_status === 'full';
  const slots = listing.available_slots;
  const shown = listing.price_visible && typeof listing.price_amount === 'number';
  const [amount, period] = shown ? priceLabel(listing).split(' / ') : [priceLabel(listing), ''];
  const map = mapUrl(listing);
  const confirmed = formatDate(listing.last_confirmed_at) || formatDate(listing.updated_at);
  const description = listing.description.trim();
  const rules = listing.house_rules.trim();

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title: listing.title }} />
      <Screen pageTitle={listing.title} flush={!underTopBar} footer={hasInquiryBar ? <InquiryBar listing={listing} notify={notify} /> : undefined}>
        <PhotoGallery photos={listing.photos} title={listing.title} overlay={(
          <>
            <View style={[styles.overlay, styles.overlayLeft, { top: overlayTop }]}>
              <IconButton icon="back" label="Back" tone="overlay" onPress={() => goBack('/')} />
            </View>
            <View style={[styles.overlay, styles.overlayRight, { top: overlayTop }]}>
              <IconButton icon="share" label="Share this listing" tone="overlay" onPress={() => void share(listing, notify)} />
              <ListingBookmark listingId={listing.id} notify={notify} />
            </View>
          </>
        )} />

        <View style={styles.body}>
          <View style={styles.summary}>
            <ThemedText type="caption" themeColor="textSecondary" style={styles.bold}>
              {propertyTypeLabel(listing.property_type)}{listing.area.trim() ? ` · ${listing.area.trim()}` : ''}
            </ThemedText>
            <ThemedText type="title" accessibilityRole="header">{listing.title}</ThemedText>
          </View>

          <FactGrid>
            <Fact value={full ? 'Full' : 'Available'} tone={full ? 'danger' : 'success'}
              label={full ? 'no open slots' : typeof slots === 'number' && slots > 0 ? `${slots} ${slots === 1 ? 'slot' : 'slots'} open` : 'taking inquiries'} />
            <Fact value={amount} label={period ? `per ${period}` : 'price not shown'} />
            <CampusDistance listing={listing} />
            {confirmed ? <Fact value={confirmed} label="last confirmed by owner" /> : null}
          </FactGrid>

          <Section title="Location">
            <ThemedText selectable>{listing.address}</ThemedText>
            {map ? (
              <Pressable accessibilityRole="link" accessibilityHint="Opens a map in your browser" onPress={() => void openExternal(map)}
                style={({ pressed }) => [styles.inlineLink, pressed && styles.pressed]}>
                <Icon name="map" size={16} color="primary" />
                <ThemedText type="linkPrimary">Open in maps</ThemedText>
              </Pressable>
            ) : null}
          </Section>

          {description ? <Section title="About this place"><ThemedText selectable>{description}</ThemedText></Section> : null}

          {listing.amenities.length ? (
            <Section title="Amenities">
              <View style={styles.chips}>
                {listing.amenities.map((name) => <Chip key={name} label={name} />)}
              </View>
            </Section>
          ) : null}

          {rules ? <Section title="House rules"><ThemedText selectable>{rules}</ThemedText></Section> : null}

          <OwnerContact listing={listing} />
        </View>
      </Screen>
      {toast ? <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { bottom: chrome.bottom + (hasInquiryBar ? 72 : 0) }]}>{toast}</View> : null}
    </View>
  );
}

function Chip({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.chip, { borderColor: theme.border }]}>
      <ThemedText type="small">{label}</ThemedText>
    </View>
  );
}

function OwnerContact({ listing }: { listing: ListingDetail }) {
  const { session } = useSession();
  const contact = listing.owner_contact;
  if (contact) {
    const phone = contact.contact_number?.trim();
    return (
      <Section title="Contact the owner">
        <ThemedText type="smallBold" selectable>{contact.full_name}</ThemedText>
        <View>
          {phone ? <ContactRow icon="phone" value={phone} action="Call" url={`tel:${phone.replace(/[\s-]/g, '')}`} detail="number" /> : null}
          <ContactRow icon="mail" value={contact.email} action="Email" url={`mailto:${contact.email}`} detail="email address" />
        </View>
      </Section>
    );
  }
  return (
    <Section title="Contact the owner">
      {session ? (
        <Notice tone="info">Owner contact details are unavailable right now. Log in again to see them.</Notice>
      ) : (
        <View style={styles.locked}>
          <Icon name="lock" size={18} color="textSecondary" />
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>Shown after you log in.</ThemedText>
        </View>
      )}
    </Section>
  );
}

/** NFR12: when no app can handle the link (e.g. no email app), say so and point to the copyable text. */
function ContactRow({ icon, value, action, url, detail }: { icon: 'phone' | 'mail'; value: string; action: string; url: string; detail: string }) {
  const [failed, setFailed] = useState(false);
  const open = () => {
    setFailed(false);
    NativeLinking.openURL(url).catch(() => setFailed(true));
  };
  return (
    <>
      <ListRow
        icon={icon}
        label={value}
        selectableLabel
        accessibilityRole="link"
        accessibilityLabel={`${action} ${value}`}
        onPress={open}
        right={<ThemedText type="linkPrimary">{action}</ThemedText>}
      />
      {failed ? <Notice tone="error">{`Couldn’t open an app for this. Copy the ${detail} above to contact the owner.`}</Notice> : null}
    </>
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: 700 },
  message: { alignItems: 'center', paddingVertical: Spacing.six },
  overlay: { position: 'absolute', flexDirection: 'row', gap: Spacing.two },
  overlayLeft: { left: Spacing.three },
  overlayRight: { right: Spacing.three },
  body: { paddingHorizontal: Spacing.three, gap: Spacing.four },
  summary: { gap: Spacing.one },
  section: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.one + 2, borderRadius: 999, borderWidth: 1 },
  inlineLink: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 44, alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
