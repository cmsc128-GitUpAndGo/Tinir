import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ListingCard } from '@/components/listing-card';
import { PagedList } from '@/components/paged-list';
import { SearchPanel } from '@/components/search-panel';
import { ThemedText } from '@/components/themed-text';
import { ListingCardSkeleton } from '@/components/ui/parts';
import { Radius, Spacing, WideContentWidth } from '@/constants/theme';
import { useListingFeed } from '@/hooks/use-listing-feed';
import { useTheme } from '@/hooks/use-theme';
import { useWindowWidth } from '@/hooks/use-window-width';
import { useViewer } from '@/lib/viewer-provider';
import type { ListingFilters } from '@/services/contracts';
import { listingsVersion } from '@/services/listing-changes';
import { emptySearch, isFiltered, toFilters, type SearchErrors, type SearchForm } from '@/services/listing-search';

/** Typing pauses this long before the results change, so each keystroke is not a request. */
const SEARCH_DELAY_MS = 350;

export default function BrowseScreen() {
  const [form, setForm] = useState<SearchForm>(emptySearch);
  const [applied, setApplied] = useState<ListingFilters>({});
  const [errors, setErrors] = useState<SearchErrors>({});
  const feed = useListingFeed(applied);
  const guest = useViewer().viewer.kind === 'guest';

  // An owner who changed a listing (price, availability, archive) sees the new version when they come back here.
  const seenVersion = useRef(listingsVersion());
  const { refresh } = feed;
  useFocusEffect(useCallback(() => {
    if (seenVersion.current === listingsVersion()) return;
    seenVersion.current = listingsVersion();
    refresh();
  }, [refresh]));

  // Apply valid search and filter values once typing pauses; invalid fields report errors without blocking other filters.
  useEffect(() => {
    const timer = setTimeout(() => {
      const result = toFilters(form);
      if (result.ok) {
        setErrors({});
        setApplied(result.filters);
        return;
      }
      setErrors(result.errors);
      const priceInvalid = Boolean(result.errors.minPrice || result.errors.maxPrice);
      const valid = toFilters({
        q: result.errors.q ? '' : form.q,
        type: form.type,
        minPrice: priceInvalid ? '' : form.minPrice,
        maxPrice: priceInvalid ? '' : form.maxPrice,
        amenities: form.amenities,
      });
      if (valid.ok) {
        setApplied((current) => {
          const next: ListingFilters = { ...valid.filters };
          if (result.errors.q && current.q) next.q = current.q;
          return next;
        });
      }
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [form]);

  const clearFilters = () => {
    setForm((current) => ({ ...emptySearch, q: current.q }));
    setErrors((current) => (current.q ? { q: current.q } : {}));
  };
  const clearAll = () => {
    setForm(emptySearch);
    setErrors({});
  };
  const filtered = isFiltered(applied);
  const theme = useTheme();
  const wide = useWindowWidth() >= 768;

  return (
    <PagedList
      pageTitle="Places near UPV"
      feed={feed}
      grid
      width={WideContentWidth}
      deferOffscreenContent
      noun={filtered ? ['matching place', 'matching places'] : ['place', 'places']}
      renderItem={(item, loadCover) => <ListingCard listing={item} loadCover={loadCover} />}
      placeholder={<><ListingCardSkeleton /><ListingCardSkeleton /></>}
      empty={filtered
        ? { icon: 'search', title: 'No places match', body: 'Try another keyword, a higher price limit, or fewer filters.', action: { label: 'Clear search and filters', onPress: clearAll } }
        : { icon: 'home', title: 'No places listed yet', body: 'Check back soon. Owners are still adding places.' }}
      hero={(
        <View style={[styles.hero, { backgroundColor: theme.tint, borderBottomColor: theme.accent }]}>
          <View style={styles.heroInner}>
            <ThemedText type="title" themeColor="primary" accessibilityRole="header" style={[styles.heroTitle, wide && styles.heroTitleWide]}>
              Find your perfect stay in Miagao.
            </ThemedText>
            <ThemedText themeColor="text" style={styles.heroBody}>
              {guest
                ? 'Discover safe, affordable, and convenient student accommodations near UPV. No account needed to browse.'
                : 'Discover safe, affordable, and convenient student accommodations near UPV.'}
            </ThemedText>
            <View style={[styles.searchCard, { backgroundColor: theme.background, shadowColor: theme.text }]}>
              <SearchPanel form={form} applied={applied} errors={errors}
                onChange={(patch) => setForm((current) => ({ ...current, ...patch }))} onClearFilters={clearFilters} />
            </View>
          </View>
        </View>
      )}
      header={(
        <View style={styles.sectionHead}>
          <ThemedText type="subtitle" accessibilityRole="header" style={styles.sectionTitle}>{filtered ? 'Search results' : 'Latest listings'}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {filtered ? 'Places that match your search and filters.' : 'Bedspaces, rooms, and apartments near UPV Miagao.'}
          </ThemedText>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  hero: { width: '100%', borderBottomWidth: 4, paddingVertical: Spacing.five },
  heroInner: { width: '100%', maxWidth: WideContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.three, gap: Spacing.two },
  heroTitle: { fontWeight: 800, maxWidth: 560 },
  heroTitleWide: { fontSize: 40, lineHeight: 46 },
  heroBody: { maxWidth: 560 },
  searchCard: {
    marginTop: Spacing.three, maxWidth: 680, borderRadius: Radius.card, padding: Spacing.three,
    shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
  },
  sectionHead: { gap: 2, paddingTop: Spacing.two },
  sectionTitle: { fontWeight: 800 },
});
