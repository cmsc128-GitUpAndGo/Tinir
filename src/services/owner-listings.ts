import type { ManagedListing, Page, PageRequest } from './contracts';
import { isListingId } from './listing-detail';
import { formatDate, formatPeso } from './listing-format';

export type ListingStatus = ManagedListing['status'];

/**
 * The two tabs on My listings: what students can see, and everything else. Unpublished lists drafts first,
 * then listings taken down, each keeping the server's order.
 */
export function listingTabs<T extends Pick<ManagedListing, 'status'>>(items: T[]): { published: T[]; unpublished: T[] } {
  return {
    published: items.filter((item) => item.status === 'published'),
    unpublished: [...items.filter((item) => item.status === 'draft'), ...items.filter((item) => item.status === 'archived')],
  };
}

/** The one-line summary under a listing on My listings, e.g. "₱2,700 / semester · 2 slots open". */
export function manageSummary(listing: Pick<ManagedListing, 'status' | 'price_visible' | 'price_amount' | 'price_period' | 'available_slots' | 'availability_status' | 'updated_at'>): string {
  const price = typeof listing.price_amount === 'number'
    ? `${formatPeso(listing.price_amount)} / ${listing.price_period === 'semester' ? 'sem' : 'mo'}${listing.price_visible ? '' : ' (hidden)'}`
    : 'No price';
  if (listing.status === 'draft') return `Draft · edited ${formatDate(listing.updated_at)}`;
  if (listing.status === 'archived') return `Taken down · ${price}`;
  if (listing.availability_status === 'full') return `${price} · Full`;
  const slots = listing.available_slots;
  return typeof slots === 'number' && slots > 0 ? `${price} · ${slots} ${slots === 1 ? 'slot' : 'slots'} open` : price;
}

/** Page size used when looking for one listing among the owner's own. */
const FIND_PAGE_SIZE = 50;
const FIND_MAX_PAGES = 20;

/**
 * FR10: finds one of the caller's own listings, drafts and archived ones included. The server has no
 * single-listing read for owners, so this pages through `owner_listings`; the server still returns only the
 * caller's own rows. Resolves null when the listing isn't theirs or doesn't exist.
 */
export async function findOwnListing(
  id: string,
  own: (page: PageRequest) => Promise<Page<ManagedListing>>,
): Promise<ManagedListing | null> {
  if (!isListingId(id)) return null;
  for (let page = 1; page <= FIND_MAX_PAGES; page++) {
    const result = await own({ page, page_size: FIND_PAGE_SIZE });
    const match = result.items.find((item) => item.id === id);
    if (match) return match;
    if (result.items.length < result.page_size) return null;
  }
  return null;
}
