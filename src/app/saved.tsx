import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { ListingCard } from '@/components/listing-card';
import { PagedList } from '@/components/paged-list';
import { RoleGate } from '@/components/role-gate';
import { ScreenTitle } from '@/components/screen';
import { ListingCardSkeleton } from '@/components/ui/parts';
import { useToast } from '@/components/ui/toast';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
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
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const prevStatus = useRef(feed.status);
  useEffect(() => {
    const prev = prevStatus.current;
    prevStatus.current = feed.status;
    if ((prev === 'refreshing' || prev === 'revalidating') && feed.status === 'ready') {
      setRemoved(new Set());
    }
  }, [feed.status]);
  const items = feed.items.filter((item) => !removed.has(item.id));

  const mark = (id: string, gone: boolean) => setRemoved((current) => {
    const next = new Set(current);
    if (gone) next.add(id); else next.delete(id);
    return next;
  });

  const unsave = async (id: string, title: string) => {
    mark(id, true);
    try {
      await savedListings.set(id, false);
      show({
        message: `Removed “${title}”`,
        action: {
          label: 'Undo',
          onPress: () => {
            mark(id, false);
            savedListings.set(id, true).catch((error) => {
              mark(id, true);
              show({ message: `Couldn’t save it again. ${backendError(error).error.message}` });
            });
          },
        },
      });
    } catch (error) {
      mark(id, false);
      show({ message: `Couldn’t remove it. ${backendError(error).error.message}` });
    }
  };

  return (
    <PagedList
      pageTitle="Saved"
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
