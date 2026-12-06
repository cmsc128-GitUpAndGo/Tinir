import type { ListingInput, ManagedListing, Page, PageRequest } from './contracts';
import { backendError } from './errors';
import { PHOTO_MAX, type ListingForm, type PickedPhoto } from './listing-form';

/** The server accepts at most 50 items per page. */
const PAGE_SIZE = 50;
const MAX_PAGES = 40;

/**
 * Published listings and drafts can be edited. The server rejects edits to archived listings (FR10).
 * A draft is an unfinished listing that students cannot see until the owner publishes it.
 */
export const canEdit = (listing: Pick<ManagedListing, 'status'>): boolean => listing.status === 'published' || listing.status === 'draft';

export const isDraft = (listing: Pick<ManagedListing, 'status'>): boolean => listing.status === 'draft';

/** Anything that is not already archived can be archived, drafts included. */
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
    // A published listing's pin was confirmed before it went live. A draft's may never have been, and the
    // confirmation is not stored, so the owner checks it again before publishing. Editing it clears it too.
    coordinatesConfirmed: hasPoint && listing.status !== 'draft',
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

/** The calls an edit needs; the screen passes the real backend, tests pass fakes. */
export interface EditApi {
  update: (id: string, changes: Partial<ListingInput>) => Promise<ManagedListing>;
  upload: (listingId: string, photo: PickedPhoto) => Promise<{ id: string }>;
  removePhoto: (listingId: string, photoId: string) => Promise<unknown>;
  /** Only needed to publish a draft. */
  publish?: (id: string) => Promise<ManagedListing>;
}

/** What survives a failed attempt, so a retry does not upload or remove the same photo twice. */
export interface EditProgress {
  /** Newly picked photo key → stored photo ID. */
  uploaded: Record<string, string>;
  /** IDs of existing photos already taken off the listing. */
  removed: string[];
}

export const initialEditProgress: EditProgress = { uploaded: {}, removed: [] };

export type EditStep = { step: 'saving' } | { step: 'removing' } | { step: 'uploading'; index: number; total: number } | { step: 'publishing' };

export type EditResult =
  /** `published` is true when a draft went live as part of this save. */
  | { status: 'saved'; listing: ManagedListing | null; published: boolean; progress: EditProgress }
  | { status: 'failed'; stage: 'details' | 'photos' | 'publish'; message: string; photoErrors: Record<string, string>; progress: EditProgress };

/**
 * A published listing must always keep at least one photo, so replacing every photo at once is only
 * possible when there is room to add the new ones first. Returns why the plan can't work, or null.
 */
export function photoPlanProblem(plan: { existing: number; removing: number; adding: number; draft?: boolean }): string | null {
  const kept = plan.existing - plan.removing;
  // A draft may have no photos yet; the one-photo rule applies when it is published.
  if (plan.draft) return kept + plan.adding > PHOTO_MAX ? `Use up to ${PHOTO_MAX} photos.` : null;
  if (kept + plan.adding < 1) return 'Add at least one photo.';
  if (kept + plan.adding > PHOTO_MAX) return `Use up to ${PHOTO_MAX} photos.`;
  if (kept === 0 && plan.removing > 0 && plan.adding >= PHOTO_MAX) {
    return `Keep at least one current photo, or add up to ${PHOTO_MAX - 1} new ones, so the listing always has a photo.`;
  }
  return null;
}

/**
 * FR10: saves an owner's edits. Details first (only the fields that changed), then photos. A published listing may never drop to zero
 * photos, so when every current photo is being replaced the last one is removed only after the new photos
 * are stored.
 * A failure stops the sequence and reports where, and what was already done is kept for the retry.
 * With `publish`, a draft goes live last, only after its details and photos are saved. If that final step
 * fails, everything else stays saved and the listing stays a draft.
 * The server still decides ownership, verification, the archived-listing rule and the photo cap (NFR5).
 */
export async function saveListingEdit(
  listing: ManagedListing,
  before: ListingInput,
  after: ListingInput,
  photos: { remove: string[]; add: PickedPhoto[] },
  previous: EditProgress,
  api: EditApi,
  onStep: (step: EditStep) => void = () => {},
  { publish = false }: { publish?: boolean } = {},
): Promise<EditResult> {
  const progress: EditProgress = { uploaded: { ...previous.uploaded }, removed: [...previous.removed] };
  const fail = (stage: 'details' | 'photos' | 'publish', message: string, photoErrors: Record<string, string> = {}): EditResult =>
    ({ status: 'failed', stage, message, photoErrors, progress });
  let latest: ManagedListing | null = null;

  const changes = changedFields(before, after);
  if (Object.keys(changes).length) {
    onStep({ step: 'saving' });
    try {
      latest = await api.update(listing.id, changes);
    } catch (error) {
      return fail('details', backendError(error).error.message);
    }
  }

  // A new photo the owner removed from the form again after an earlier attempt stored it comes off the listing.
  const keep = new Set(photos.add.map((photo) => photo.key));
  for (const [key, photoId] of Object.entries(progress.uploaded)) {
    if (keep.has(key)) continue;
    try {
      await api.removePhoto(listing.id, photoId);
      delete progress.uploaded[key];
    } catch (error) {
      return fail('photos', `A photo couldn’t be taken off the listing. ${backendError(error).error.message}`);
    }
  }

  const toRemove = photos.remove.filter((id) => !progress.removed.includes(id));
  const replacingAll = photos.remove.length >= listing.photos.length && photos.add.length > 0;
  const heldBack = replacingAll ? toRemove.pop() : undefined;

  const removeOne = async (id: string): Promise<EditResult | null> => {
    try {
      await api.removePhoto(listing.id, id);
      progress.removed.push(id);
      return null;
    } catch (error) {
      return fail('photos', `A photo couldn’t be removed. ${backendError(error).error.message}`);
    }
  };

  if (toRemove.length) onStep({ step: 'removing' });
  for (const id of toRemove) {
    const failed = await removeOne(id);
    if (failed) return failed;
  }

  const pending = photos.add.filter((photo) => !progress.uploaded[photo.key]);
  const photoErrors: Record<string, string> = {};
  for (const [index, photo] of pending.entries()) {
    onStep({ step: 'uploading', index: index + 1, total: pending.length });
    try {
      progress.uploaded[photo.key] = (await api.upload(listing.id, photo)).id;
    } catch (error) {
      photoErrors[photo.key] = backendError(error).error.message;
      // A rate limit or lost session fails every later upload the same way; stop instead of repeating it.
      if (['RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'EMAIL_UNVERIFIED', 'NOT_FOUND'].includes(backendError(error).error.code)) break;
    }
  }
  const missing = pending.filter((photo) => !progress.uploaded[photo.key]).length;
  if (missing) {
    const first = Object.values(photoErrors)[0];
    return fail('photos', `${missing} of ${pending.length} new photos weren’t uploaded${first ? `: ${first}` : '.'} Your other changes are saved.`, photoErrors);
  }

  if (heldBack && !progress.removed.includes(heldBack)) {
    const failed = await removeOne(heldBack);
    if (failed) return failed;
  }

  if (publish) {
    if (!api.publish) return fail('publish', 'Publishing isn’t available right now.');
    onStep({ step: 'publishing' });
    try {
      latest = await api.publish(listing.id);
    } catch (error) {
      return fail('publish', `${backendError(error).error.message} Your changes are saved and the listing is still a draft.`);
    }
  }

  return { status: 'saved', listing: latest, published: publish, progress };
}
