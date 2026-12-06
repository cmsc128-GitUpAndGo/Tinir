import { useCallback, useEffect, useState } from 'react';

import { isBackendConfigured } from '@/lib/supabase/client';
import { listings } from '@/services/backend';
import type { ManagedListing } from '@/services/contracts';
import { backendError } from '@/services/errors';
import { findOwnListing } from '@/services/listing-edit';

export type OwnListingState =
  | { status: 'loading' }
  | { status: 'ready'; listing: ManagedListing }
  /** Not among the signed-in owner's listings: it does not exist, or belongs to someone else. */
  | { status: 'missing' }
  | { status: 'error'; message: string };

/** One of the signed-in owner's listings (FR10), drafts and archived ones included. */
export function useOwnListing(id: string | undefined) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; state: OwnListingState } | null>(null);
  const key = `${id}|${attempt}`;

  useEffect(() => {
    if (!id) return;
    let active = true;
    const settle = (state: OwnListingState) => { if (active) setLoaded({ key, state }); };
    if (!isBackendConfigured()) {
      settle({ status: 'error', message: 'This listing is unavailable because the app is not connected to the backend.' });
    } else {
      findOwnListing(id, listings.own).then(
        (listing) => settle(listing ? { status: 'ready', listing } : { status: 'missing' }),
        (error) => settle({ status: 'error', message: backendError(error).error.message }),
      );
    }
    return () => { active = false; };
  }, [id, key]);

  const state: OwnListingState = !id ? { status: 'missing' } : loaded?.key === key ? loaded.state : { status: 'loading' };
  return { state, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}
