/**
 * Remembers that an owner changed a listing in this session, so screens that may be showing the old
 * version (for example the Browse tab, which stays open behind My listings) load it again (FR10).
 * Nothing is stored on the device: this resets whenever the app restarts, and every screen already
 * loads fresh data when it first opens.
 */
let version = 0;
const notices = new Map<string, string>();

/** Call after any successful edit, availability change, publish or archive. `notice` is shown once on that listing. */
export function markListingsChanged(listingId?: string, notice?: string): void {
  version += 1;
  if (listingId && notice) notices.set(listingId, notice);
}

/** Changes every time `markListingsChanged` runs. A screen remembers the value it last loaded at. */
export const listingsVersion = (): number => version;

/** The one-time message for a listing, or null. Reading it clears it. */
export function takeListingNotice(listingId: string): string | null {
  const notice = notices.get(listingId) ?? null;
  notices.delete(listingId);
  return notice;
}
