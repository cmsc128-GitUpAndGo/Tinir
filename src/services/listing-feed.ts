import type { Listing, Page } from './contracts';

export const FEED_PAGE_SIZE = 20;

/** "1 listing", "3 listings": `noun` is `[singular, plural]` (NFR11). */
export function countLabel(count: number, noun: readonly [string, string]): string {
  return `${count.toLocaleString('en-PH')} ${count === 1 ? noun[0] : noun[1]}`;
}

/** Any paged record list keyed by id: public listings, saved listings, inquiries, owner listings. */
export interface FeedState<T extends { id: string } = Listing> {
  items: T[];
  /** Last page successfully loaded; 0 before the first response. */
  page: number;
  hasMore: boolean;
  status: FeedMode | 'ready' | 'error';
  error: string | null;
  /** The request that produced `error`, so a retry repeats it rather than guessing from the items shown. */
  failed: FeedMode | null;
}

export type FeedMode = 'loading' | 'refreshing' | 'loading-more' | 'revalidating';

export const initialFeed: FeedState<never> = { items: [], page: 0, hasMore: true, status: 'loading', error: null, failed: null };

export type FeedAction<T extends { id: string } = Listing> =
  | { type: 'start'; mode: FeedMode }
  | { type: 'page'; page: Page<T> }
  | { type: 'replace-pages'; pages: Page<T>[] }
  | { type: 'fail'; message: string };

export function feedReducer<T extends { id: string }>(state: FeedState<T>, action: FeedAction<T>): FeedState<T> {
  switch (action.type) {
    case 'start':
      // A fresh load (first load, or new search filters) never shows the previous query's records.
      if (action.mode === 'loading') return { ...(initialFeed as FeedState<T>), status: 'loading' };
      return { ...state, status: action.mode, error: null, failed: null };
    case 'page': {
      const { items, page, page_size } = action.page;
      // Page 1 replaces the list (initial load or pull-to-refresh); later pages append without duplicates.
      const base = page === 1 ? [] : state.items;
      const seen = new Set(base.map((item) => item.id));
      return {
        items: [...base, ...items.filter((item) => !seen.has(item.id))],
        page,
        // The API has no total count, so a short page marks the end.
        hasMore: items.length === page_size,
        status: 'ready',
        error: null,
        failed: null,
      };
    }
    case 'replace-pages': {
      const last = action.pages.at(-1);
      if (!last) return state;
      const items = new Map<string, T>();
      for (const page of action.pages) {
        for (const item of page.items) {
          if (!items.has(item.id)) items.set(item.id, item);
        }
      }
      return {
        items: [...items.values()],
        page: last.page,
        hasMore: last.items.length === last.page_size,
        status: 'ready',
        error: null,
        failed: null,
      };
    }
    case 'fail':
      // `status` still names the request that was in flight.
      return { ...state, status: 'error', error: action.message, failed: state.status === 'ready' || state.status === 'error' ? null : state.status };
  }
}

/** The page to request for a given action, or null when nothing should load. */
export function nextPage(state: FeedState<{ id: string }>, mode: FeedMode): number | null {
  if (mode !== 'loading-more') return 1;
  // A failed page can be retried; a page already in flight cannot be requested twice.
  if (!state.hasMore || (state.status !== 'ready' && state.status !== 'error')) return null;
  return state.page + 1;
}

/** What "Try again" repeats: the failed request. A failed refresh reloads page 1 even when older items remain. */
export function retryMode(state: FeedState<{ id: string }>): FeedMode {
  return state.failed ?? (state.items.length ? 'refreshing' : 'loading');
}

/**
 * Which request the current error belongs to, so the list can say what went wrong where it happened:
 * the first load, a refresh that left older items on screen, or loading the next page. Null when not failed.
 */
export function feedFailure(state: FeedState<{ id: string }>): 'initial' | 'refresh' | 'more' | null {
  if (state.status !== 'error') return null;
  if (!state.items.length) return 'initial';
  return retryMode(state) === 'loading-more' ? 'more' : 'refresh';
}

/** Records item IDs that have entered the viewport; returns `current` unchanged when nothing new appeared. */
export function mergeVisibleIds(
  current: ReadonlySet<string>,
  viewableItems: readonly { item?: { id?: string } | null }[],
): ReadonlySet<string> {
  const unseen: string[] = [];
  for (const entry of viewableItems) {
    const id = entry.item?.id;
    if (id && !current.has(id)) unseen.push(id);
  }
  return unseen.length ? new Set([...current, ...unseen]) : current;
}

/**
 * Decides whether a list row should load deferred media (NFR1).
 * The first row loads immediately so above-the-fold covers do not wait for a layout/viewability pass;
 * rows below the fold wait until they enter the viewport.
 */
export function shouldLoadDeferredRow(
  id: string,
  index: number,
  columns: number,
  seenIds: ReadonlySet<string>,
  deferOffscreenContent: boolean,
): boolean {
  if (!deferOffscreenContent) return true;
  return index < Math.max(1, columns) || seenIds.has(id);
}
