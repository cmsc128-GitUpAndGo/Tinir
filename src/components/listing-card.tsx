import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { amenityIcon, Icon } from '@/components/ui/icon';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { usePhotoUrl } from '@/hooks/use-photo-url';
import { useTheme } from '@/hooks/use-theme';
import type { Listing } from '@/services/contracts';
import { priceLabel, propertyTypeLabel } from '@/services/listing-format';

/**
 * A listing summary in the wireframes' card style: photo with an availability badge, title, area, price, type and
 * amenity icons. With `link` (the default) it opens the listing's details (FR6). `onUnsave` adds a filled heart
 * that removes it from Saved (FR13). `coverUri` shows a photo that isn't uploaded yet, for the owner's preview.
 */
export function ListingCard({ listing, link = true, loadCover = true, onUnsave, coverUri }: {
  listing: Listing; link?: boolean; loadCover?: boolean; onUnsave?: () => void; coverUri?: string;
}) {
  const label = cardLabel(listing);
  const card = <CardBody listing={listing} label={link ? undefined : label} loadCover={loadCover} linked={link} coverUri={coverUri} />;
  const linked = !link ? card : (
    <Link href={{ pathname: '/listing/[id]', params: { id: listing.id } }} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={label} accessibilityHint="Opens the listing details"
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
        {card}
      </Pressable>
    </Link>
  );
  if (!onUnsave) return linked;
  // A sibling of the link, not inside it, so tapping the heart never also opens the listing.
  return (
    <View style={styles.flex}>
      {linked}
      <View style={styles.heart}>
        <IconButton icon="savedOn" label={`Remove ${listing.title} from saved`} onPress={onUnsave} tone="photo" size={36}
          iconColor={Colors.light.saved} selected />
      </View>
    </View>
  );
}

function cardLabel(listing: Listing) {
  const full = listing.availability_status === 'full';
  const location = listing.area.trim() || 'Location shared on the listing';
  return `${listing.title}. ${propertyTypeLabel(listing.property_type)}. ${location}. ${priceLabel(listing)}.${full ? ' Currently full.' : ''}`;
}

/** `label` makes the card one accessible element when it is not wrapped in a link. */
function CardBody({ listing, label, loadCover, linked, coverUri }: {
  listing: Listing; label?: string; loadCover: boolean; linked: boolean; coverUri?: string;
}) {
  const theme = useTheme();
  const cover = [...listing.photos].sort((a, b) => a.sort_order - b.sort_order)[0];
  const { url: storedUrl, failed } = usePhotoUrl(loadCover ? cover?.id : undefined);
  const url = coverUri ?? storedUrl;
  const full = listing.availability_status === 'full';
  const location = listing.area.trim();
  const shown = listing.price_visible && typeof listing.price_amount === 'number';
  const [amount, period] = shown ? priceLabel(listing).split(' / ') : [priceLabel(listing), ''];

  return (
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.background, shadowColor: theme.text }]}
      accessible={Boolean(label)} accessibilityLabel={label}>
      <View style={[styles.media, { backgroundColor: theme.backgroundElement }]}>
        {url ? (
          <Image
            source={cover ? { uri: url, cacheKey: `listing-photo-${cover.id}` } : { uri: url }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={200}
            accessibilityIgnoresInvertColors
          />
        ) : !cover || failed ? (
          <View style={styles.placeholder}>
            <Icon name="photo" size={24} color="textSecondary" />
            <ThemedText type="caption" themeColor="textSecondary">No photo</ThemedText>
          </View>
        ) : null}
        <View style={[styles.badge, { backgroundColor: full ? theme.warning : theme.primary }]}>
          <View style={[styles.dot, { backgroundColor: full ? theme.onStatus : theme.onPrimary }]} />
          <ThemedText type="caption" themeColor={full ? 'onStatus' : 'onPrimary'} style={styles.bold}>{full ? 'Full' : 'Available'}</ThemedText>
        </View>
      </View>
      <View style={styles.body}>
        <ThemedText type="section" numberOfLines={1} style={styles.title}>{listing.title}</ThemedText>
        <View style={styles.location}>
          <Icon name="pin" size={16} color="primary" />
          <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1} style={styles.flex}>
            {location || 'Location on the listing'}
          </ThemedText>
        </View>
        <ThemedText type={shown ? 'subtitle' : 'smallBold'} themeColor="primary" numberOfLines={1} style={shown ? styles.price : styles.hiddenPrice}>
          {amount}
          {period ? <ThemedText type="caption" themeColor="textSecondary" style={styles.period}> / {period.toUpperCase()}</ThemedText> : null}
        </ThemedText>
        <View style={[styles.type, { backgroundColor: theme.accent }]}>
          <ThemedText type="caption" themeColor="primary" style={styles.bold}>{propertyTypeLabel(listing.property_type)}</ThemedText>
        </View>
        <View style={styles.footer}>
          <View style={styles.amenities} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {listing.amenities.slice(0, 4).map((name) => (
              <View key={name} style={[styles.amenity, { backgroundColor: theme.backgroundElement }]}>
                <Icon name={amenityIcon(name)} size={14} color="textSecondary" />
              </View>
            ))}
            {listing.amenities.length > 4 ? (
              <ThemedText type="caption" themeColor="textSecondary">+{listing.amenities.length - 4}</ThemedText>
            ) : null}
          </View>
          {linked ? (
            <View style={styles.more}>
              <ThemedText type="caption" themeColor="primary" style={styles.bold}>View details</ThemedText>
              <Icon name="arrowRight" size={14} color="primary" />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  link: { flex: 1, borderRadius: Radius.card },
  pressed: { opacity: 0.85 },
  card: {
    borderRadius: Radius.card, borderWidth: 1, overflow: 'hidden', flex: 1,
    shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  media: { aspectRatio: 1.6, width: '100%' },
  placeholder: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  badge: {
    position: 'absolute', top: Spacing.two, left: Spacing.two, flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: Spacing.two + 2, paddingVertical: 3, borderRadius: Radius.pill,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  bold: { fontWeight: 700 },
  heart: { position: 'absolute', top: Spacing.two, right: Spacing.two },
  body: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.one + 2 },
  title: { fontSize: 18, lineHeight: 24 },
  location: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  price: { fontWeight: 800 },
  hiddenPrice: { lineHeight: 26 },
  period: { fontWeight: 600 },
  type: { alignSelf: 'flex-start', paddingHorizontal: Spacing.three, paddingVertical: 3, borderRadius: Radius.pill, minWidth: 72, alignItems: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, minHeight: 28, marginTop: Spacing.one },
  amenities: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  amenity: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
