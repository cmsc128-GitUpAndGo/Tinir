import type { ListingInput, ManagedListing, Page, PageRequest } from './contracts';
import type { ListingForm } from './listing-form';

/** The server accepts at most 50 items per page. */
const PAGE_SIZE = 50;
const MAX_PAGES = 40;

/**
 * Only published listings are edited in the app. A save-draft interface is outside US1–US14 (REQUIREMENTS §
 * Availability/removal), and the server rejects edits to archived listings (FR10).
 */
export const canEdit = (listing: Pick<ManagedListing, 'status'>): boolean => listing.status === 'published';

/** Anything that is not already archived can be archived, including a stray unfinished listing. */
export const canArchive = (listing: Pick<ManagedListing, 'status'>): boolean => listing.status !== 'archived';

/**
 * The single-listing read only returns published listings, so a listing has to be found in the owner's
 * own list; that also finds archived ones, so the edit screen can explain why they can't be edited. The server only ever returns listings the caller owns, so another owner's ID is simply
 * never found (NFR5).
 */
export async function findOwnListing(
  id: string,
  fetchPage: (page: PageRequest) => Promise<Page<ManagedListing>>,
): Promise<ManagedListing | null> {
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await fetchPage({ page, page_size: PAGE_SIZE });
    const found = result.items.find((item) => item.id === id);
    if (found) return found;
    if (result.items.length < PAGE_SIZE) return null;
  }
  return null;
}

/** Integer centavos as the text an owner types: 250000 -> "2500", 250050 -> "2500.50". */
export function pesosText(centavos: number | null | undefined): string {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return '';
  const pesos = Math.floor(centavos / 100);
  const cents = centavos % 100;
  return cents ? `${pesos}.${String(cents).padStart(2, '0')}` : String(pesos);
}

/** Listings carry amenity names; the update call needs IDs. Names the reference list lacks are dropped. */
export function amenityIdsFor(names: readonly string[], reference: readonly { id: string; name: string }[]): string[] {
  const wanted = new Set(names);
  return reference.filter((row) => wanted.has(row.name)).map((row) => row.id);
}

const point = (value: number | null | undefined): number | null => {
  const number = value === null || value === undefined ? NaN : Number(value);
  return Number.isFinite(number) ? number : null;
};

/** The request that would leave the listing exactly as it is now. Compared with the owner's edits to find changes. */
export function inputFromListing(listing: ManagedListing, reference: readonly { id: string; name: string }[]): ListingInput {
  return {
    title: listing.title.trim(),
    property_type: listing.property_type,
    address: (listing.address ?? '').trim(),
    area: (listing.area ?? '').trim(),
    description: (listing.description ?? '').trim(),
    house_rules: (listing.house_rules ?? '').trim(),
    latitude: point(listing.latitude),
    longitude: point(listing.longitude),
    price_visible: listing.price_visible,
    price_amount: typeof listing.price_amount === 'number' ? listing.price_amount : null,
    price_period: listing.price_period ?? 'monthly',
    available_slots: listing.available_slots ?? null,
    availability_status: listing.availability_status,
    amenity_ids: amenityIdsFor(listing.amenities, reference).sort(),
  };
}

/** Fills the listing form with a listing's current values. Photos are managed separately from the form. */
export function formFromListing(listing: ManagedListing, reference: readonly { id: string; name: string }[]): ListingForm {
  const lat = point(listing.latitude);
  const lng = point(listing.longitude);
  const hasPoint = lat !== null && lng !== null;
  return {
    title: listing.title,
    type: listing.property_type,
    address: listing.address ?? '',
    area: listing.area ?? '',
    description: listing.description ?? '',
    houseRules: listing.house_rules ?? '',
    coordinates: hasPoint ? `${lat}, ${lng}` : '',
    // The owner already confirmed these on the map. Editing them clears the confirmation again.
    coordinatesConfirmed: hasPoint,
    priceVisible: listing.price_visible,
    price: pesosText(listing.price_amount),
    pricePeriod: listing.price_period ?? 'monthly',
    slots: listing.available_slots === null || listing.available_slots === undefined ? '' : String(listing.available_slots),
    availability: listing.availability_status,
    amenityIds: amenityIdsFor(listing.amenities, reference),
    photos: [],
  };
}

const sameIds = (a: readonly string[] = [], b: readonly string[] = []) =>
  a.length === b.length && [...a].sort().every((id, index) => id === [...b].sort()[index]);

/** Only the fields that differ, so an unchanged field is never rewritten and an unchanged form sends nothing. */
export function changedFields(before: ListingInput, after: ListingInput): Partial<ListingInput> {
  const changes: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof ListingInput)[]) {
    if (key === 'amenity_ids') {
      if (!sameIds(before.amenity_ids, after.amenity_ids)) changes[key] = after.amenity_ids;
    } else if ((before[key] ?? null) !== (after[key] ?? null)) {
      changes[key] = after[key] ?? null;
    }
  }
  return changes as Partial<ListingInput>;
}
