import type { ListingInput, ManagedListing } from './contracts';
import { backendError } from './errors';
import type { PickedPhoto } from './listing-form';

/** The calls the publish flow needs; the screen passes the real backend, tests pass fakes. */
export interface PublishApi {
  create: (input: ListingInput) => Promise<ManagedListing>;
  update: (id: string, input: ListingInput) => Promise<ManagedListing>;
  upload: (listingId: string, photo: PickedPhoto) => Promise<{ id: string }>;
  removePhoto: (listingId: string, photoId: string) => Promise<unknown>;
  reorderPhotos: (listingId: string, photoIds: string[]) => Promise<unknown>;
  publish: (id: string) => Promise<ManagedListing>;
}

/** What survives a failed attempt, so a retry reuses the draft and skips photos already stored. */
export interface PublishProgress {
  draftId: string | null;
  /** Picked photo key → stored photo ID. */
  uploaded: Record<string, string>;
}

export type PublishStep =
  | { step: 'saving' }
  | { step: 'uploading'; index: number; total: number }
  | { step: 'publishing' };

export type PublishResult =
  | { status: 'published'; listing: ManagedListing; progress: PublishProgress }
  /** The draft is saved but not published, so no listing goes live with missing photos. */
  | { status: 'failed'; stage: 'save' | 'photos' | 'publish'; message: string; photoErrors: Record<string, string>; progress: PublishProgress };

export const initialProgress: PublishProgress = { draftId: null, uploaded: {} };

type Failed = Extract<PublishResult, { status: 'failed' }>;

/**
 * Saves the listing as a draft and uploads its photos one at a time. Shared by Publish and Save as draft, so
 * both create or update the same draft and neither repeats a photo that is already stored.
 */
async function storeDraft(
  input: ListingInput,
  photos: PickedPhoto[],
  previous: PublishProgress,
  api: PublishApi,
  onStep: (step: PublishStep) => void,
): Promise<{ draftId: string; progress: PublishProgress } | Failed> {
  const progress: PublishProgress = { draftId: previous.draftId, uploaded: { ...previous.uploaded } };
  const fail = (stage: 'save' | 'photos', message: string, photoErrors: Record<string, string> = {}): Failed =>
    ({ status: 'failed', stage, message, photoErrors, progress });

  onStep({ step: 'saving' });
  try {
    progress.draftId = progress.draftId
      ? (await api.update(progress.draftId, input)).id
      : (await api.create(input)).id;
  } catch (error) {
    return fail('save', backendError(error).error.message);
  }
  const draftId = progress.draftId!;

  // Photos removed from the form since the last attempt come off the draft first, freeing their slots.
  const keep = new Set(photos.map((photo) => photo.key));
  for (const [key, photoId] of Object.entries(progress.uploaded)) {
    if (keep.has(key)) continue;
    try {
      await api.removePhoto(draftId, photoId);
      delete progress.uploaded[key];
    } catch (error) {
      const failure = backendError(error).error;
      if (failure.code === 'NOT_FOUND') {
        delete progress.uploaded[key];
        continue;
      }
      return fail('photos', `A removed photo couldn’t be taken off the draft. ${failure.message}`);
    }
  }

  const pending = photos.filter((photo) => !progress.uploaded[photo.key]);
  const photoErrors: Record<string, string> = {};
  for (const [index, photo] of pending.entries()) {
    onStep({ step: 'uploading', index: index + 1, total: pending.length });
    try {
      progress.uploaded[photo.key] = (await api.upload(draftId, photo)).id;
    } catch (error) {
      photoErrors[photo.key] = backendError(error).error.message;
      // A rate limit or lost session fails every later upload the same way; stop instead of repeating it.
      if (['RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'EMAIL_UNVERIFIED', 'NOT_FOUND'].includes(backendError(error).error.code)) break;
    }
  }
  const failed = Object.keys(photoErrors).length;
  const missing = pending.filter((photo) => !progress.uploaded[photo.key]).length;
  if (missing) {
    const first = Object.values(photoErrors)[0];
    return fail('photos', `${missing} of ${photos.length} photos weren’t uploaded${failed ? `: ${first}` : '.'} Your listing is saved as a draft.`, photoErrors);
  }

  // New photos are stored after the others, in the order picked. Once some were stored by an earlier attempt,
  // the owner may have rearranged them since, so the form's order is saved explicitly.
  if (Object.keys(previous.uploaded).length && photos.length > 1) {
    try {
      await api.reorderPhotos(draftId, photos.map((photo) => progress.uploaded[photo.key]));
    } catch (error) {
      return fail('photos', `The photo order couldn’t be saved. ${backendError(error).error.message}`);
    }
  }
  return { draftId, progress };
}

/**
 * FR9: saves the listing as a draft, uploads its photos one at a time, and publishes only once every
 * photo is stored. Failed photos are reported per photo; the draft and the stored photos are kept for the
 * retry. The server still decides ownership, verification, the photo cap and the publish rules (NFR5).
 */
export async function publishListing(
  input: ListingInput,
  photos: PickedPhoto[],
  previous: PublishProgress,
  api: PublishApi,
  onStep: (step: PublishStep) => void = () => {},
): Promise<PublishResult> {
  const stored = await storeDraft(input, photos, previous, api, onStep);
  if ('status' in stored) return stored;
  const { draftId, progress } = stored;

  onStep({ step: 'publishing' });
  try {
    const listing = await api.publish(draftId);
    return { status: 'published', listing, progress };
  } catch (error) {
    return { status: 'failed', stage: 'publish', message: `${backendError(error).error.message} Your listing is saved as a draft.`, photoErrors: {}, progress };
  }
}

export type DraftResult = { status: 'saved'; progress: PublishProgress } | Failed;

/**
 * FR9/FR10: keeps the listing as a draft without publishing it. Photos are optional. Saving again reuses the
 * same draft (a retry never creates a second one), and nothing here can make the listing visible to students.
 */
export async function saveDraft(
  input: ListingInput,
  photos: PickedPhoto[],
  previous: PublishProgress,
  api: Pick<PublishApi, 'create' | 'update' | 'upload' | 'removePhoto' | 'reorderPhotos'>,
  onStep: (step: PublishStep) => void = () => {},
): Promise<DraftResult> {
  const stored = await storeDraft(input, photos, previous, { ...api, publish: async () => { throw new Error('Not used when saving a draft.'); } }, onStep);
  return 'status' in stored ? stored : { status: 'saved', progress: stored.progress };
}
