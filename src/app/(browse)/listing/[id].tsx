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
import { amenityIcon, Icon } from '@/components/ui/icon';
import { EmptyState, ListRow } from '@/components/ui/parts';
import { useToast } from '@/components/ui/toast';
import { Radius, Spacing, WideContentWidth } from '@/constants/theme';
import { useChromeInsets, WEB_TOP_BAR_HEIGHT } from '@/hooks/use-chrome-insets';
import { useListingDetail } from '@/hooks/use-listing-detail';
import { useTheme } from '@/hooks/use-theme';
import { useWindowWidth } from '@/hooks/use-window-width';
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

/** From this width on web, the listing uses the wireframes' three-column layout. */
const WIDE_DETAIL_FROM = 1024;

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
  const width = useWindowWidth();
  const { viewer } = useViewer();
  const hasInquiryBar = viewer.kind !== 'loading' && !(viewer.kind === 'member' && viewer.profile.role === 'owner');
  const { toast, show } = useToast(0);
  const notify = useCallback((message: string, undo?: () => void) => show({ message, action: undo ? { label: 'Undo', onPress: undo } : undefined }), [show]);
  // On wide web the tab bar sits over the top of the page, so the photo starts below it.
  const underTopBar = Platform.OS === 'web' && chrome.top === WEB_TOP_BAR_HEIGHT;
  // The wireframes' three columns: photos, details, then availability and actions.
  const wide = underTopBar && width >= WIDE_DETAIL_FROM;
  const overlayTop = underTopBar ? Spacing.two : insets.top + Spacing.two;
  const confirmed = formatDate(listing.last_confirmed_at) || formatDate(listing.updated_at);
  const description = listing.description.trim();
  const rules = listing.house_rules.trim();
  const actions = (
    <View style={[styles.overlay, styles.overlayRight, { top: overlayTop }]}>
      <IconButton icon="share" label="Share this listing" tone="photo" onPress={() => void share(listing, notify)} />
      <ListingBookmark listingId={listing.id} notify={notify} />
    </View>
  );
  const details = (
    <>
      <Summary listing={listing} />
      {/* In one column, whether there is space comes before the description; wide screens show it at the side. */}
      {wide ? null : <AvailabilityCard listing={listing} confirmed={confirmed} />}
      {listing.amenities.length ? (
        <Section title="Amenities">
          <View style={styles.amenities}>
            {listing.amenities.map((name) => <AmenityTile key={name} label={name} />)}
          </View>
        </Section>
      ) : null}
      {description ? <Section title="Description"><ThemedText selectable>{description}</ThemedText></Section> : null}
      {rules ? <Section title="House rules"><ThemedText selectable>{rules}</ThemedText></Section> : null}
      <LocationSection listing={listing} />
    </>
  );

  if (wide) {
    return (
      <View style={styles.flex}>
        <Stack.Screen options={{ title: listing.title }} />
        <Screen pageTitle={listing.title} width={WideContentWidth}>
          <Pressable accessibilityRole="link" onPress={() => goBack('/')} style={({ pressed }) => [styles.backLink, pressed && styles.pressed]}>
            <Icon name="back" size={18} color="primary" />
            <ThemedText type="linkPrimary">Back to browsing</ThemedText>
          </Pressable>
          <View style={styles.columns}>
            <View style={styles.photoColumn}>
              <View style={styles.rounded}>
                <PhotoGallery photos={listing.photos} title={listing.title} height={380} overlay={actions} />
              </View>
            </View>
            <View style={styles.detailColumn}>{details}</View>
            <View style={styles.sideColumn}>
              <AvailabilityCard listing={listing} confirmed={confirmed} />
              {hasInquiryBar ? <InquiryBar listing={listing} notify={notify} panel /> : null}
              <OwnerContact listing={listing} />
            </View>
          </View>
        </Screen>
        {toast ? <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { bottom: chrome.bottom }]}>{toast}</View> : null}
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title: listing.title }} />
      <Screen pageTitle={listing.title} flush={!underTopBar} footer={hasInquiryBar ? <InquiryBar listing={listing} notify={notify} /> : undefined}>
        <PhotoGallery photos={listing.photos} title={listing.title} overlay={(
          <>
            <View style={[styles.overlay, styles.overlayLeft, { top: overlayTop }]}>
              <IconButton icon="back" label="Back" tone="photo" onPress={() => goBack('/')} />
            </View>
            {actions}
          </>
        )} />

        <View style={styles.body}>
          {details}
          <OwnerContact listing={listing} />
        </View>
      </Screen>
      {toast ? <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { bottom: chrome.bottom + (hasInquiryBar ? 72 : 0) }]}>{toast}</View> : null}
    </View>
  );
}

/** Title, area, price and type, as in the wireframes' listing header. */
function Summary({ listing }: { listing: ListingDetail }) {
  const theme = useTheme();
  const shown = listing.price_visible && typeof listing.price_amount === 'number';
  const [amount, period] = shown ? priceLabel(listing).split(' / ') : [priceLabel(listing), ''];
  const area = listing.area.trim();
  return (
    <View style={styles.summary}>
      <ThemedText type="title" accessibilityRole="header">{listing.title}</ThemedText>
      {area ? (
        <View style={styles.inline}>
          <Icon name="pin" size={18} color="primary" />
          <ThemedText type="small" themeColor="textSecondary">{area}</ThemedText>
        </View>
      ) : null}
      <View style={styles.priceRow}>
        <ThemedText type={shown ? 'title' : 'section'} themeColor="primary" style={styles.price}>
          {amount}
          {period ? <ThemedText type="small" themeColor="textSecondary"> / {period.toUpperCase()}</ThemedText> : null}
        </ThemedText>
        <View style={[styles.pill, { backgroundColor: theme.accent }]}>
          <ThemedText type="smallBold" themeColor="primary">{propertyTypeLabel(listing.property_type)}</ThemedText>
        </View>
      </View>
    </View>
  );
}

/** Availability, campus distance and the owner's last confirmation, in the green side card. */
function AvailabilityCard({ listing, confirmed }: { listing: ListingDetail; confirmed: string }) {
  const theme = useTheme();
  const full = listing.availability_status === 'full';
  const slots = listing.available_slots;
  return (
    <View style={[styles.sideCard, { backgroundColor: theme.tint }]}>
      <FactGrid>
        <Fact value={full ? 'Full' : 'Available'} tone={full ? 'danger' : 'success'}
          label={full ? 'no open slots' : typeof slots === 'number' && slots > 0 ? `${slots} ${slots === 1 ? 'slot' : 'slots'} open` : 'taking inquiries'} />
        <CampusDistance listing={listing} />
        {confirmed ? <Fact value={confirmed} label="last confirmed by owner" /> : null}
      </FactGrid>
    </View>
  );
}

function LocationSection({ listing }: { listing: ListingDetail }) {
  const map = mapUrl(listing);
  return (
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
  );
}

/** An amenity as the wireframes draw it: an icon in a circle over its name. */
function AmenityTile({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View style={styles.amenity}>
      <View style={[styles.amenityIcon, { backgroundColor: theme.backgroundSelected }]}>
        <Icon name={amenityIcon(label)} size={22} color="text" />
      </View>
      <ThemedText type="caption" style={styles.center}>{label}</ThemedText>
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
  center: { textAlign: 'center' },
  message: { alignItems: 'center', paddingVertical: Spacing.six },
  overlay: { position: 'absolute', flexDirection: 'row', gap: Spacing.two },
  overlayLeft: { left: Spacing.three },
  overlayRight: { right: Spacing.three },
  body: { paddingHorizontal: Spacing.three, gap: Spacing.four },
  summary: { gap: Spacing.one },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.three, rowGap: Spacing.one, marginTop: Spacing.one },
  price: { fontWeight: 800 },
  pill: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.one, borderRadius: Radius.pill, minWidth: 88, alignItems: 'center' },
  section: { gap: Spacing.two },
  amenities: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  amenity: { width: 84, alignItems: 'center', gap: Spacing.one },
  amenityIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  inlineLink: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 44, alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 44, alignSelf: 'flex-start' },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.five },
  photoColumn: { flex: 1.2, minWidth: 0 },
  rounded: { borderRadius: Radius.card, overflow: 'hidden' },
  detailColumn: { flex: 1, minWidth: 0, gap: Spacing.four },
  sideColumn: { width: 300, gap: Spacing.three },
  sideCard: { borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
});
