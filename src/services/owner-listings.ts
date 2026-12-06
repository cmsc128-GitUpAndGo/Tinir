import type { ManagedListing, Page, PageRequest } from './contracts';
import { formatDate, formatPeso } from './listing-format';

export type ListingStatus = ManagedListing['status'];

/** How many of the loaded listings are in each status, for the status tabs on My listings. */
export function statusCounts(items: Pick<ManagedListing, 'status'>[]): Record<ListingStatus, number> {
  const counts: Record<ListingStatus, number> = { published: 0, draft: 0, archived: 0 };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

/** The one-line summary under a listing on My listings, e.g. "₱2,700 / semester · 2 slots open". */
export function manageSummary(listing: Pick<ManagedListing, 'status' | 'price_visible' | 'price_amount' | 'price_period' | 'available_slots' | 'availability_status' | 'updated_at'>): string {
  const price = typeof listing.price_amount === 'number'
    ? `${formatPeso(listing.price_amount)} / ${listing.price_period === 'semester' ? 'sem' : 'mo'}${listing.price_visible ? '' : ' (hidden)'}`
    : 'No price';
  if (listing.status === 'draft') return `Draft · edited ${formatDate(listing.updated_at)}`;
  if (listing.status === 'archived') return `Archived · ${price}`;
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
  for (let page = 1; page <= FIND_MAX_PAGES; page++) {
    const result = await own({ page, page_size: FIND_PAGE_SIZE });
    const match = result.items.find((item) => item.id === id);
    if (match) return match;
    if (result.items.length < result.page_size) return null;
  }
  return null;
}
