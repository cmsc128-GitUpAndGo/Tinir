import { router } from 'expo-router';

import { ListingCard } from '@/components/listing-card';
import { PagedList } from '@/components/paged-list';
import { RoleGate } from '@/components/role-gate';
import { ScreenTitle } from '@/components/screen';
import { ListingCardSkeleton } from '@/components/ui/parts';
import { useToast } from '@/components/ui/toast';
import { WideContentWidth } from '@/constants/theme';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
import { useFeedOverrides } from '@/hooks/use-feed-overrides';
import { usePagedFeed } from '@/hooks/use-listing-feed';
import { savedListings } from '@/services/backend';
import { backendError } from '@/services/errors';
import { countLabel } from '@/services/listing-feed';

/** Student-only (FR5). The server returns only the caller's own saved listings. */
export default function SavedScreen() {
  return <RoleGate area="saved">{(profile) => <SavedList key={profile.id} />}</RoleGate>;
}

/** The shortlist (FR13). The heart on each card removes it, with Undo. */
function SavedList() {
  const feed = usePagedFeed(savedListings.list, { refreshOnFocus: true });
  const chrome = useChromeInsets();
  const { toast, show } = useToast(chrome.bottom);
  const { getOverride, setOverride } = useFeedOverrides<boolean>(feed);
  const items = feed.items.filter((item) => !getOverride(item.id));
  const mark = (id: string, gone: boolean, pending = false) => setOverride(id, () => gone, pending);

  const undo = async (id: string) => {
    mark(id, false, true);
    try {
      await savedListings.set(id, true);
      mark(id, false);
      // An intervening refresh may have removed the card from the loaded pages.
      feed.refresh();
    } catch (error) {
      mark(id, true);
      show({ message: `Couldn’t save it again. ${backendError(error).error.message}` });
    }
  };

  const unsave = async (id: string, title: string) => {
    mark(id, true, true);
    try {
      await savedListings.set(id, false);
      mark(id, true);
      show({ message: `Removed “${title}”`, action: { label: 'Undo', onPress: () => void undo(id) } });
    } catch (error) {
      mark(id, false);
      show({ message: `Couldn’t remove it. ${backendError(error).error.message}` });
    }
  };

  return (
    <PagedList
      pageTitle="Saved"
      width={WideContentWidth}
      feed={{ ...feed, items }}
      grid
      noun={['saved place', 'saved places']}
      renderItem={(item) => <ListingCard listing={item} onUnsave={() => void unsave(item.id, item.title)} />}
      placeholder={<ListingCardSkeleton />}
      empty={{
        icon: 'saved',
        title: 'No saved places yet',
        body: 'Tap the heart on any listing to keep it here and compare later.',
        action: { label: 'Browse places', onPress: () => router.navigate('/') },
      }}
      header={<ScreenTitle title="Saved" subtitle={items.length && !feed.hasMore ? countLabel(items.length, ['place', 'places']) : undefined} />}
      overlay={toast}
    />
  );
}
