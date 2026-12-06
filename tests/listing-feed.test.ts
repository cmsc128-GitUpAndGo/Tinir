import { describe, expect, it } from 'vitest';
import type { Listing } from '../src/services/contracts';
import {
  countLabel,
  FEED_PAGE_SIZE,
  feedFailure,
  feedReducer,
  initialFeed,
  mergeVisibleIds,
  nextPage,
  retryMode,
  shouldLoadDeferredRow,
  type FeedState,
} from '../src/services/listing-feed';

const listing = (id: string): Listing => ({
  id, title: id, property_type: 'room', area: 'Miagao', price_visible: false, price_period: 'monthly',
  availability_status: 'available', photos: [], amenities: [], created_at: '', updated_at: '',
});
const ids = (state: FeedState) => state.items.map((item) => item.id);

describe('listing feed pagination (FR1)', () => {
  it('loads a full first page and allows another', () => {
    const state = feedReducer(initialFeed, { type: 'page', page: { items: [listing('a'), listing('b')], page: 1, page_size: 2 } });
    expect(ids(state)).toEqual(['a', 'b']);
    expect(state.hasMore).toBe(true);
    expect(nextPage(state, 'loading-more')).toBe(2);
  });

  it('appends later pages without duplicates and stops on a short page', () => {
    let state = feedReducer(initialFeed, { type: 'page', page: { items: [listing('a'), listing('b')], page: 1, page_size: 2 } });
    state = feedReducer(state, { type: 'page', page: { items: [listing('b'), listing('c')], page: 2, page_size: 2 } });
    expect(ids(state)).toEqual(['a', 'b', 'c']);
    state = feedReducer(state, { type: 'page', page: { items: [listing('d')], page: 3, page_size: 2 } });
    expect(ids(state)).toEqual(['a', 'b', 'c', 'd']);
    expect(state.hasMore).toBe(false);
    expect(nextPage(state, 'loading-more')).toBeNull();
  });

  it('replaces the list on refresh', () => {
    let state = feedReducer(initialFeed, { type: 'page', page: { items: [listing('a'), listing('b')], page: 1, page_size: 2 } });
    state = feedReducer(state, { type: 'page', page: { items: [listing('z')], page: 1, page_size: 2 } });
    expect(ids(state)).toEqual(['z']);
    expect(nextPage(state, 'refreshing')).toBe(1);
  });

  it('keeps loaded pages during background revalidation and replaces them together', () => {
    let state = feedReducer(initialFeed, { type: 'page', page: { items: [listing('a'), listing('b')], page: 1, page_size: 2 } });
    state = feedReducer(state, { type: 'page', page: { items: [listing('c'), listing('d')], page: 2, page_size: 2 } });
    state = feedReducer(state, { type: 'start', mode: 'revalidating' });
    expect(ids(state)).toEqual(['a', 'b', 'c', 'd']);
    expect(state.page).toBe(2);

    const failed = feedReducer(state, { type: 'fail', message: 'offline' });
    expect(ids(failed)).toEqual(ids(state));
    expect(retryMode(failed)).toBe('revalidating');
    expect(feedFailure(failed)).toBe('refresh');

    state = feedReducer(state, { type: 'replace-pages', pages: [
      { items: [listing('b'), listing('c')], page: 1, page_size: 2 },
      { items: [listing('d')], page: 2, page_size: 2 },
    ] });
    expect(ids(state)).toEqual(['b', 'c', 'd']);
    expect(state.page).toBe(2);
    expect(state.hasMore).toBe(false);
  });

  it('keeps loaded items on failure and blocks duplicate page loads', () => {
    let state = feedReducer(initialFeed, { type: 'page', page: { items: [listing('a')], page: 1, page_size: 1 } });
    state = feedReducer(state, { type: 'start', mode: 'loading-more' });
    expect(nextPage(state, 'loading-more')).toBeNull();
    state = feedReducer(state, { type: 'fail', message: 'offline' });
    expect(ids(state)).toEqual(['a']);
    expect(state.error).toBe('offline');
    expect(nextPage(state, 'loading-more')).toBe(2);
  });

  it('drops the previous query’s records when a new search starts loading (FR12)', () => {
    let state = feedReducer(initialFeed, { type: 'page', page: { items: [listing('a'), listing('b')], page: 1, page_size: 2 } });
    state = feedReducer(state, { type: 'page', page: { items: [listing('c'), listing('d')], page: 2, page_size: 2 } });
    state = feedReducer(state, { type: 'start', mode: 'loading' });
    expect(ids(state)).toEqual([]);
    expect(state.page).toBe(0);
    expect(state.hasMore).toBe(true);
    expect(nextPage(state, 'loading')).toBe(1);
  });

  describe('retry repeats the failed request', () => {
    const full = () => feedReducer(initialFeed, { type: 'page', page: { items: [listing('a'), listing('b')], page: 1, page_size: 2 } });
    const failRefresh = (state: FeedState) =>
      feedReducer(feedReducer(state, { type: 'start', mode: 'refreshing' }), { type: 'fail', message: 'offline' });

    it('reloads page 1 after a failed refresh of a full page, not page 2', () => {
      const state = failRefresh(full());
      expect(ids(state)).toEqual(['a', 'b']);
      expect(retryMode(state)).toBe('refreshing');
      expect(nextPage(state, retryMode(state))).toBe(1);
      expect(feedFailure(state)).toBe('refresh');
    });

    it('reloads page 1 after a failed refresh following the final short page', () => {
      let state = feedReducer(full(), { type: 'page', page: { items: [listing('c')], page: 2, page_size: 2 } });
      expect(state.hasMore).toBe(false);
      state = failRefresh(state);
      expect(retryMode(state)).toBe('refreshing');
      expect(nextPage(state, retryMode(state))).toBe(1);
      state = feedReducer(state, { type: 'page', page: { items: [listing('z')], page: 1, page_size: 2 } });
      expect(ids(state)).toEqual(['z']);
      expect(state.error).toBeNull();
    });

    it('requests the same next page after a failed page load', () => {
      let state = feedReducer(full(), { type: 'start', mode: 'loading-more' });
      state = feedReducer(state, { type: 'fail', message: 'offline' });
      expect(retryMode(state)).toBe('loading-more');
      expect(nextPage(state, retryMode(state))).toBe(2);
      expect(feedFailure(state)).toBe('more');
    });

    it('repeats the first load when nothing has loaded', () => {
      const state = feedReducer(feedReducer(initialFeed, { type: 'start', mode: 'loading' }), { type: 'fail', message: 'offline' });
      expect(retryMode(state)).toBe('loading');
      expect(nextPage(state, retryMode(state))).toBe(1);
      expect(feedFailure(state)).toBe('initial');
      expect(feedFailure(full())).toBeNull();
    });
  });
});

describe('deferred offscreen cover loading (NFR1)', () => {
  it('uses the documented 20-item default feed page size', () => {
    expect(FEED_PAGE_SIZE).toBe(20);
  });

  it('loads the first row immediately and defers below-the-fold rows until seen', () => {
    const empty = new Set<string>();
    // 1-column mobile: row 0 loads immediately; row 1+ waits for viewport visibility.
    expect(shouldLoadDeferredRow('a', 0, 1, empty, true)).toBe(true);
    expect(shouldLoadDeferredRow('b', 1, 1, empty, true)).toBe(false);

    // 2-column wide layout: top row (indices 0 and 1) loads immediately; index 2+ defers.
    expect(shouldLoadDeferredRow('a', 0, 2, empty, true)).toBe(true);
    expect(shouldLoadDeferredRow('b', 1, 2, empty, true)).toBe(true);
    expect(shouldLoadDeferredRow('c', 2, 2, empty, true)).toBe(false);

    // Once a row enters the viewport, its cover loads and stays enabled.
    const seen = mergeVisibleIds(empty, [{ item: { id: 'c' } }]);
    expect(shouldLoadDeferredRow('c', 2, 2, seen, true)).toBe(true);
    expect(shouldLoadDeferredRow('d', 3, 2, seen, true)).toBe(false);
  });

  it('loads all rows when offscreen deferral is disabled', () => {
    expect(shouldLoadDeferredRow('z', 19, 1, new Set(), false)).toBe(true);
  });

  it('preserves set identity when no new IDs enter the viewport and ignores missing items', () => {
    const initial = new Set(['a']);
    expect(mergeVisibleIds(initial, [{ item: { id: 'a' } }, { item: null }, { item: undefined }, {}])).toBe(initial);

    const updated = mergeVisibleIds(initial, [{ item: { id: 'a' } }, { item: { id: 'b' } }, { item: null }]);
    expect(updated).not.toBe(initial);
    expect([...updated]).toEqual(['a', 'b']);
  });
});

describe('countLabel (NFR11)', () => {
  it('uses the singular for one and the plural otherwise', () => {
    expect(countLabel(1, ['inquiry', 'inquiries'])).toBe('1 inquiry');
    expect(countLabel(0, ['inquiry', 'inquiries'])).toBe('0 inquiries');
    expect(countLabel(1200, ['place', 'places'])).toBe('1,200 places');
  });
});
