import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { isBackendConfigured } from '@/lib/supabase/client';
import { listings } from '@/services/backend';
import type { ListingFilters, Page, PageRequest } from '@/services/contracts';
import { backendError } from '@/services/errors';
import {
  FEED_PAGE_SIZE,
  feedReducer,
  initialFeed,
  nextPage,
  retryMode,
  type FeedMode as Mode,
  type FeedState,
} from '@/services/listing-feed';

/**
 * Paged records from one backend read. `fetchPage` must be stable (a module-level function), and the
 * server decides what the caller may see; this hook only pages through it.
 */
export function usePagedFeed<T extends { id: string }>(
  fetchPage: (page: PageRequest) => Promise<Page<T>>,
  { refreshOnFocus = false } = {},
) {
  const [state, dispatch] = useReducer(feedReducer<T>, initialFeed as FeedState<T>);
  const latest = useRef(state);
  const inFlight = useRef<Mode | null>(null);
  const request = useRef(0);
  // The request number when the last successful refresh started.
  const [refreshRevision, setRefreshRevision] = useState(0);

  useEffect(() => {
    latest.current = state;
  }, [state]);

  const load = useCallback(async (mode: Mode) => {
    // Refresh may supersede a page load; a second page load waits for the first.
    if (mode === 'loading-more' && inFlight.current) return;
    const current = latest.current;
    const page = nextPage(current, mode);
    if (page === null) return;
    const throughPage = mode === 'revalidating' ? Math.max(1, current.page) : page;
    const id = ++request.current;
    inFlight.current = mode;
    dispatch({ type: 'start', mode });
    try {
      if (!isBackendConfigured()) throw new Error('not configured');
      if (mode === 'revalidating') {
        const pages: Page<T>[] = [];
        for (let number = page; number <= throughPage; number++) {
          const result = await fetchPage({ page: number, page_size: FEED_PAGE_SIZE });
          if (id !== request.current) return;
          pages.push(result);
          if (result.items.length < result.page_size) break;
        }
        // Replace the loaded range together so the list never drops to page 1 between requests.
        dispatch({ type: 'replace-pages', pages });
        setRefreshRevision(id);
      } else {
        const result = await fetchPage({ page, page_size: FEED_PAGE_SIZE });
        if (id === request.current) {
          dispatch({ type: 'page', page: result });
          if (mode === 'refreshing') setRefreshRevision(id);
        }
      }
    } catch (error) {
      if (id !== request.current) return;
      const message = isBackendConfigured()
        ? backendError(error).error.message
        : 'Couldn’t load the list right now. Try again later.';
      dispatch({ type: 'fail', message });
    } finally {
      if (id === request.current) inFlight.current = null;
    }
  }, [fetchPage]);

  useEffect(() => {
    if (!refreshOnFocus) void load('loading');
  }, [load, refreshOnFocus]);

  useFocusEffect(useCallback(() => {
    if (refreshOnFocus) void load(latest.current.page ? 'revalidating' : 'loading');
  }, [load, refreshOnFocus]));

  return {
    ...state,
    refreshRevision,
    requestRevision: useCallback(() => request.current, []),
    refresh: useCallback(() => load('refreshing'), [load]),
    loadMore: useCallback(() => load('loading-more'), [load]),
    retry: useCallback(() => load(retryMode(latest.current)), [load]),
  };
}

/**
 * Paged public listings matching `filters` (FR1, FR12). The server returns only published listings and
 * guest-safe fields. New filters start again from page 1, and later pages keep the same filters.
 */
export function useListingFeed(filters: ListingFilters = {}) {
  const key = JSON.stringify(filters);
  const fetchPage = useCallback(
    (page: PageRequest) => listings.list({ ...(JSON.parse(key) as ListingFilters), ...page }),
    [key],
  );
  return usePagedFeed(fetchPage);
}
