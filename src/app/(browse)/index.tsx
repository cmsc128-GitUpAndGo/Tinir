import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ListingCard } from '@/components/listing-card';
import { PagedList } from '@/components/paged-list';
import { ScreenTitle } from '@/components/screen';
import { SearchPanel } from '@/components/search-panel';
import { ListingCardSkeleton } from '@/components/ui/parts';
import { useListingFeed } from '@/hooks/use-listing-feed';
import { useViewer } from '@/lib/viewer-provider';
import type { ListingFilters } from '@/services/contracts';
import { listingsVersion } from '@/services/listing-changes';
import { emptySearch, hasPriceRange, isFiltered, toFilters, type SearchErrors, type SearchForm } from '@/services/listing-search';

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

  // Apply the form once typing pauses. An invalid range keeps the current results and explains the problem.
  useEffect(() => {
    const timer = setTimeout(() => {
      const result = toFilters(form);
      if (result.ok) {
        setErrors({});
        setApplied(result.filters);
      } else {
        setErrors(result.errors);
      }
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [form]);

  const clear = () => setForm(emptySearch);
  const filtered = isFiltered(applied);

  return (
    <PagedList
      pageTitle="Places near UPV"
      feed={feed}
      grid
      deferOffscreenContent
      noun={filtered ? ['matching place', 'matching places'] : ['place', 'places']}
      renderItem={(item, loadCover) => <ListingCard listing={item} loadCover={loadCover} />}
      placeholder={<><ListingCardSkeleton /><ListingCardSkeleton /></>}
      empty={filtered
        ? { icon: 'search', title: 'No places match', body: 'Try another keyword, a higher price limit, or fewer filters.', action: { label: 'Clear search and filters', onPress: clear } }
        : { icon: 'home', title: 'No places listed yet', body: 'Check back soon. Owners are still adding places.' }}
      header={
        <>
          <ScreenTitle title="Places near UPV"
            subtitle={guest ? 'Bedspaces, rooms, and apartments. No account needed to browse.' : undefined} />
          <SearchPanel form={form} errors={errors} priceRangeActive={hasPriceRange(applied)}
            onChange={(patch) => setForm((current) => ({ ...current, ...patch }))} onClear={clear} />
        </>
      }
    />
  );
}
