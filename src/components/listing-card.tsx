import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Radius, Spacing } from '@/constants/theme';
import { usePhotoUrl } from '@/hooks/use-photo-url';
import { useTheme } from '@/hooks/use-theme';
import type { Listing } from '@/services/contracts';
import { priceLabel, propertyTypeLabel } from '@/services/listing-format';

/**
 * A compact listing summary: photo, price first, title, then type and area. With `link` (the default) it
 * opens the listing's details (FR6). `onUnsave` adds a filled heart that removes it from Saved (FR13).
 */
export function ListingCard({ listing, link = true, loadCover = true, onUnsave }: {
  listing: Listing; link?: boolean; loadCover?: boolean; onUnsave?: () => void;
}) {
  const theme = useTheme();
  const label = cardLabel(listing);
  const card = <CardBody listing={listing} label={link ? undefined : label} loadCover={loadCover} />;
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
        <IconButton icon="savedOn" label={`Remove ${listing.title} from saved`} onPress={onUnsave} tone="overlay" size={36}
          iconColor={theme.saved} selected />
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
function CardBody({ listing, label, loadCover }: { listing: Listing; label?: string; loadCover: boolean }) {
  const theme = useTheme();
  const cover = [...listing.photos].sort((a, b) => a.sort_order - b.sort_order)[0];
  const { url, failed } = usePhotoUrl(loadCover ? cover?.id : undefined);
  const full = listing.availability_status === 'full';
  const location = listing.area.trim();
  const shown = listing.price_visible && typeof listing.price_amount === 'number';
  const [amount, period] = shown ? priceLabel(listing).split(' / ') : [priceLabel(listing), ''];

  return (
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.background }]} accessible={Boolean(label)} accessibilityLabel={label}>
      <View style={[styles.media, { backgroundColor: theme.backgroundElement }]}>
        {url ? (
          <Image
            source={{ uri: url, cacheKey: `listing-photo-${cover!.id}` }}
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
        {full && (
          <View style={[styles.badge, { backgroundColor: theme.danger }]}>
            <ThemedText type="caption" themeColor="onStatus" style={styles.bold}>Full</ThemedText>
          </View>
        )}
      </View>
      <View style={styles.body}>
        <ThemedText type="section" numberOfLines={1}>
          {amount}
          {period ? <ThemedText type="caption" themeColor="textSecondary"> / {period}</ThemedText> : null}
        </ThemedText>
        <ThemedText type="smallBold" numberOfLines={1}>{listing.title}</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
          {propertyTypeLabel(listing.property_type)}{location ? ` · ${location}` : ''}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  link: { flex: 1, borderRadius: Radius.lg },
  pressed: { opacity: 0.85 },
  card: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', flex: 1 },
  media: { aspectRatio: 2, width: '100%' },
  placeholder: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  badge: { position: 'absolute', top: Spacing.two, left: Spacing.two, paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 6 },
  bold: { fontWeight: 700 },
  heart: { position: 'absolute', top: Spacing.two, right: Spacing.two },
  body: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2, gap: 2 },
});
