import { router, useIsFocused, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { IconButton } from '@/components/form';
import { useTheme } from '@/hooks/use-theme';
import { useViewer } from '@/lib/viewer-provider';
import { access } from '@/services/access';
import { savedListings } from '@/services/backend';
import { backendError } from '@/services/errors';
import { withReturnPath } from '@/services/return-path';

type Notify = (message: string, undo?: () => void) => void;

/**
 * The save heart on a listing (FR13). Students toggle it; a guest is sent to log in and comes back here; an
 * unverified account is sent to Account to verify. Owners don't see it. `notify` reports the outcome, with
 * Undo after a change.
 */
export function ListingBookmark({ listingId, notify }: { listingId: string; notify: Notify }) {
  const { viewer } = useViewer();
  const permission = access('saved', viewer);
  if (!permission.allowed) {
    if (permission.reason === 'login') {
      const here = `/listing/${listingId}` as Href;
      return <IconButton icon="saved" tone="overlay" label="Log in to save this listing" onPress={() => router.push(withReturnPath('/auth/login', here))} />;
    }
    if (permission.reason === 'unverified') {
      return <IconButton icon="saved" tone="overlay" label="Verify your email to save listings" onPress={() => router.push('/account')} />;
    }
    return null;
  }
  if (viewer.kind !== 'member') return null;
  return <BookmarkControl key={`${viewer.profile.id}:${listingId}`} listingId={listingId} notify={notify} />;
}

function BookmarkControl({ listingId, notify }: { listingId: string; notify: Notify }) {
  const theme = useTheme();
  const focused = useIsFocused();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const writing = useRef(false);

  useEffect(() => {
    // A pending write will supply the latest state when it completes.
    if (!focused || writing.current) return;
    let active = true;
    savedListings.status(listingId).then(
      (result) => { if (active) setSaved(result.saved); },
      (failure) => {
        if (active) notify(`Couldn’t check whether this listing is saved. ${backendError(failure).error.message}`);
      },
    );
    return () => { active = false; };
  }, [listingId, focused, attempt, notify]);

  async function write(target: boolean, undoable = true) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    // Send an explicit target state so retrying a lost response cannot toggle it back.
    try {
      const result = await savedListings.set(listingId, target);
      setSaved(result.saved);
      notify(result.saved ? 'Saved to your shortlist' : 'Removed from saved', undoable ? () => void write(!result.saved, false) : undefined);
    } catch (failure) {
      notify(`Couldn’t ${target ? 'save this listing' : 'remove this listing from Saved'}. ${backendError(failure).error.message}`);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  if (saved === null) {
    return <IconButton icon="saved" tone="overlay" label="Checking whether this listing is saved. Tap to try again" onPress={() => setAttempt((value) => value + 1)} />;
  }
  return (
    <IconButton icon={saved ? 'savedOn' : 'saved'} tone="overlay" selected={saved} disabled={busy}
      iconColor={saved ? theme.saved : undefined}
      label={saved ? 'Saved. Remove from saved' : 'Save listing'} onPress={() => void write(!saved)} />
  );
}
