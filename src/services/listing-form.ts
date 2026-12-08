import type { ListingInput, ManagedListing, PropertyType } from './contracts';
import { centavos, PRICE_MAX_PESOS } from './listing-search';

/**
 * FR9 proposed upload rules (docs/REQUIREMENTS.md, pending team confirmation): 1–10 photos, JPEG/PNG/WebP,
 * 5 MB each. The media function enforces the same limits and re-encodes every photo without metadata.
 */
export const PHOTO_MIN = 1;
export const PHOTO_MAX = 10;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Server column limits (app_private.listings). */
export const LIMITS = { title: 120, address: 255, area: 100, description: 10000, houseRules: 10000, slots: 999 } as const;

/** A photo the owner picked. `file` is the browser File on web; native uploads use `uri`. */
export interface PickedPhoto {
  key: string;
  uri: string;
  name: string;
  type: string;
  size: number | null;
  file?: Blob;
}

export interface ListingForm {
  title: string;
  type: PropertyType | null;
  address: string;
  area: string;
  description: string;
  houseRules: string;
  /** "latitude, longitude" in decimal degrees, as copied from a map app. */
  coordinates: string;
  /** The owner checked the coordinates on a map. Editing the coordinates clears it. */
  coordinatesConfirmed: boolean;
  /** Proposed default: hidden (FR6/FR9 price-visibility amendment). */
  priceVisible: boolean;
  price: string;
  pricePeriod: 'monthly' | 'semester';
  slots: string;
  availability: 'available' | 'full';
  amenityIds: string[];
  photos: PickedPhoto[];
}

export type ListingField = Exclude<keyof ListingForm, 'priceVisible' | 'pricePeriod' | 'availability' | 'amenityIds'>;
export type ListingErrors = Partial<Record<ListingField, string>>;

export const emptyListing: ListingForm = {
  title: '', type: null, address: '', area: '', description: '', houseRules: '', coordinates: '', coordinatesConfirmed: false,
  priceVisible: false, price: '', pricePeriod: 'monthly', slots: '', availability: 'available', amenityIds: [], photos: [],
};

const DEGREES = /^[-+]?\d{1,3}(\.\d+)?$/;

/**
 * Parses "10.6435, 122.2285" (or space-separated) into decimal degrees, rounded to six decimals, the
 * precision the server stores. Returns null when the text is not a valid pair.
 */
export function parseCoordinates(text: string): { latitude: number; longitude: number } | null {
  const parts = text.trim().split(/\s*[,\s]\s*/).filter(Boolean);
  if (parts.length !== 2 || !parts.every((part) => DEGREES.test(part))) return null;
  const [rawLatitude, rawLongitude] = parts.map(Number);
  if (Math.abs(rawLatitude) > 90 || Math.abs(rawLongitude) > 180) return null;
  const latitude = Math.round(rawLatitude * 1e6) / 1e6 || 0;
  const longitude = Math.round(rawLongitude * 1e6) / 1e6 || 0;
  return { latitude, longitude };
}

/** Coordinates as the form shows them, with the six decimals the server stores. */
export function formatCoordinates(point: { latitude: number; longitude: number }): string {
  return `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`;
}

/** Patterns that carry a pin in Google Maps and Apple Maps links: `@lat,lng`, `!3dlat!4dlng`, `q=lat,lng`, `ll=lat,lng`. */
const LINK_PATTERNS = [
  /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/,
  /@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/,
  /[?&](?:q|query|ll|sll|center|destination)=(-?\d{1,3}\.\d+)(?:,|%2C)(?:\s|%20|\+)*(-?\d{1,3}\.\d+)/i,
];

/**
 * Reads a location the owner pasted: plain "lat, lng" or a full Google Maps or Apple Maps link that carries
 * the pin. Short links (maps.app.goo.gl) hide the pin behind a redirect, so they return null. Coordinates
 * are rounded to six decimals, the precision the server stores.
 */
export function parseLocation(text: string): { latitude: number; longitude: number } | null {
  const direct = parseCoordinates(text);
  if (direct) return direct;
  for (const pattern of LINK_PATTERNS) {
    const match = text.match(pattern);
    if (!match) continue;
    const latitude = Math.round(Number(match[1]) * 1e6) / 1e6;
    const longitude = Math.round(Number(match[2]) * 1e6) / 1e6;
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return { latitude, longitude };
  }
  return null;
}

/** Why a picked file can't be uploaded, or null when it meets the upload rules. */
export function photoProblem(photo: Pick<PickedPhoto, 'type' | 'size'>): string | null {
  if (!(PHOTO_TYPES as readonly string[]).includes(photo.type)) return 'This file can’t be used. Choose a JPG, PNG, or WebP picture.';
  if (photo.size !== null && photo.size > PHOTO_MAX_BYTES) return 'This photo is over 5 MB. Choose a smaller one.';
  return null;
}

const tooLong = (value: string, max: number) => value.length > max ? `Use ${max.toLocaleString('en-PH')} characters or fewer.` : undefined;

export type ListingCheck = { ok: true; input: ListingInput } | { ok: false; errors: ListingErrors };

/** When editing, photos already stored on the listing count toward the 1–10 rule alongside the newly picked ones. */
export interface CheckOptions { existingPhotos?: number }

/**
 * FR9: checks the form and builds the create_listing request. The server repeats every rule; this gives
 * field-level feedback before anything is saved (NFR12).
 */
export function validateListing(form: ListingForm, options: CheckOptions = {}): ListingCheck {
  return check(form, { draft: false, photos: true, ...options });
}

/**
 * Saving a draft (FR9/FR10) asks only for what the server needs to create a listing: a title, a property
 * type and an address. Photos, a confirmed map pin and the rest can wait until the owner publishes. What the
 * owner has entered must still be valid, and a visible price still needs an amount, because the database
 * refuses a visible price without one even on a draft. Publishing a draft goes through `validateListing`.
 */
export function validateDraft(form: ListingForm, options: CheckOptions = {}): ListingCheck {
  return check(form, { draft: true, photos: true, ...options });
}

/**
 * FR9, FR10: every rule except the photos, for editing a listing whose photos are already stored, and for
 * checking one step of the new-listing form.
 */
export function validateListingDetails(form: ListingForm): ListingCheck {
  return check(form, { draft: false, photos: false });
}

function check(form: ListingForm, { draft, photos, existingPhotos = 0 }: CheckOptions & { draft: boolean; photos: boolean }): ListingCheck {
  const errors: ListingErrors = {};
  const title = form.title.trim();
  const address = form.address.trim();
  const area = form.area.trim();
  const description = form.description.trim();
  const houseRules = form.houseRules.trim();

  if (!title) errors.title = 'Enter a title.';
  else errors.title = tooLong(title, LIMITS.title);
  if (!form.type) errors.type = 'Choose bedspace, room, or apartment.';
  if (!address) errors.address = 'Enter the address.';
  else errors.address = tooLong(address, LIMITS.address);
  errors.area = tooLong(area, LIMITS.area);
  errors.description = tooLong(description, LIMITS.description);
  errors.houseRules = tooLong(houseRules, LIMITS.houseRules);

  const point = parseLocation(form.coordinates);
  if (!form.coordinates.trim()) {
    if (!draft) errors.coordinates = 'Add the pin so students can find the place.';
  } else if (!point) errors.coordinates = 'We couldn’t find a pin in that. Paste coordinates (like 10.6435, 122.2285), a full Google Maps link (not a short maps.app.goo.gl link), or use your current location.';
  else if (!draft && !form.coordinatesConfirmed) errors.coordinatesConfirmed = 'Check the pin on the map, then confirm it.';

  // A hidden price may be left blank. An entered amount is kept for the owner only (FR6, FR9).
  const amount = centavos(form.price);
  if (amount === null) {
    if (form.priceVisible) errors.price = 'Enter the price, or hide it to ask students to contact you.';
  } else if (Number.isNaN(amount)) errors.price = 'Enter a peso amount, like 2500 or 2,500.50.';
  else if (amount <= 0) errors.price = 'Enter an amount above ₱0.';
  else if (amount > PRICE_MAX_PESOS * 100) errors.price = `Enter ₱${PRICE_MAX_PESOS.toLocaleString('en-PH')} or less.`;

  const slotsText = form.slots.trim();
  const slots = slotsText ? Number(slotsText) : null;
  if (slotsText && (!/^\d+$/.test(slotsText) || slots! > LIMITS.slots)) errors.slots = `Enter a whole number from 0 to ${LIMITS.slots}.`;

  if (photos) {
    const photoCount = existingPhotos + form.photos.length;
    if (!draft && photoCount < PHOTO_MIN) errors.photos = 'Add at least one photo.';
    else if (photoCount > PHOTO_MAX) errors.photos = `Use up to ${PHOTO_MAX} photos.`;
    else if (form.photos.some((photo) => photoProblem(photo))) errors.photos = 'Remove the photos marked as unsupported.';
  }

  for (const key of Object.keys(errors) as ListingField[]) if (errors[key] === undefined) delete errors[key];
  if (Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    input: {
      title,
      property_type: form.type!,
      address,
      area,
      description,
      house_rules: houseRules,
      latitude: point ? point.latitude : null,
      longitude: point ? point.longitude : null,
      price_visible: form.priceVisible,
      price_amount: amount,
      price_period: form.pricePeriod,
      available_slots: slots,
      availability_status: form.availability,
      amenity_ids: [...form.amenityIds].sort(),
    },
  };
}

/** The new-listing steps and the fields each one checks before Continue (FR9). */
export const LISTING_STEPS: { title: string; fields: ListingField[] }[] = [
  { title: 'About the place', fields: ['title', 'type', 'description', 'houseRules'] },
  { title: 'Where is it?', fields: ['address', 'area', 'coordinates', 'coordinatesConfirmed'] },
  { title: 'Price and availability', fields: ['price', 'slots'] },
  { title: 'Photos and review', fields: ['photos'] },
];

/** The errors that belong to one step, so Continue only stops on that step's fields. */
export function stepErrors(errors: ListingErrors, step: number): ListingErrors {
  const fields = LISTING_STEPS[step]?.fields ?? [];
  return Object.fromEntries(Object.entries(errors).filter(([key]) => fields.includes(key as ListingField))) as ListingErrors;
}

/** Pesos for a price field, e.g. 250050 -> "2,500.50"; empty when there is no amount. */
export function priceText(centavos: number | null | undefined): string {
  if (typeof centavos !== 'number') return '';
  const whole = String(Math.floor(centavos / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = centavos % 100;
  return cents ? `${whole}.${String(cents).padStart(2, '0')}` : whole;
}

/**
 * FR10: an owner's listing as the edit form holds it. Amenities come back as names, so `amenityIds` maps
 * them to IDs; names it doesn't know are dropped. A published listing's stored pin counts as already checked.
 */
export function toListingForm(listing: ManagedListing, amenityIds: Record<string, string>): ListingForm {
  const pinned = typeof listing.latitude === 'number' && typeof listing.longitude === 'number';
  return {
    title: listing.title,
    type: listing.property_type,
    address: listing.address,
    area: listing.area,
    description: listing.description,
    houseRules: listing.house_rules,
    coordinates: pinned ? formatCoordinates({ latitude: listing.latitude!, longitude: listing.longitude! }) : '',
    // A draft may have been saved before its pin was checked, and the check isn't stored, so it is asked
    // again before publishing.
    coordinatesConfirmed: pinned && listing.status !== 'draft',
    priceVisible: listing.price_visible,
    price: priceText(listing.price_amount),
    pricePeriod: listing.price_period ?? 'monthly',
    slots: typeof listing.available_slots === 'number' ? String(listing.available_slots) : '',
    availability: listing.availability_status,
    amenityIds: listing.amenities.map((name) => amenityIds[name]).filter((id): id is string => Boolean(id)),
    photos: [],
  };
}
