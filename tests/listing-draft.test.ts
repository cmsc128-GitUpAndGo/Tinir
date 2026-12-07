import { describe, expect, it, vi } from 'vitest';
import type { ListingInput, ManagedListing } from '../src/services/contracts';
import { BackendError } from '../src/services/errors';
import { emptyListing, toListingForm, validateDraft, validateListing, validateListingDetails, type ListingForm, type PickedPhoto } from '../src/services/listing-form';
import { initialProgress, saveDraft, type PublishApi } from '../src/services/listing-publish';

const photo = (key: string, overrides: Partial<PickedPhoto> = {}): PickedPhoto => ({ key, uri: `file:///${key}.jpg`, name: `${key}.jpg`, type: 'image/jpeg', size: 10, ...overrides });
const minimal: ListingForm = { ...emptyListing, title: 'Room near gate', type: 'room', address: '1 Fictional St' };
const complete: ListingForm = { ...minimal, coordinates: '10.6435, 122.2285', coordinatesConfirmed: true, photos: [photo('a')] };
const managed = (overrides: Partial<ManagedListing> = {}): ManagedListing => ({
  id: 'd1', owner_id: 'o1', status: 'draft', title: 'Room near gate', property_type: 'room', area: '', address: '1 Fictional St',
  description: '', house_rules: '', latitude: null, longitude: null, price_visible: false, price_amount: null, price_period: 'monthly',
  available_slots: null, availability_status: 'available', photos: [], amenities: [], last_confirmed_at: null,
  created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-02T00:00:00Z', ...overrides,
});

describe('saving a draft: form rules (FR9/FR10)', () => {
  it('accepts a title, type and address alone, with no photo, pin or price', () => {
    const checked = validateDraft(minimal);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.input).toMatchObject({ title: 'Room near gate', property_type: 'room', address: '1 Fictional St', latitude: null, longitude: null, price_amount: null, price_visible: false });
  });

  it('still needs a title, type and address', () => {
    const checked = validateDraft(emptyListing);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(Object.keys(checked.errors).sort()).toEqual(['address', 'title', 'type']);
  });

  it('the same minimal form cannot be published', () => {
    const checked = validateListing(minimal);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(Object.keys(checked.errors).sort()).toEqual(['coordinates', 'photos']);
  });

  it('does not ask for a confirmed pin, but rejects coordinates that are not valid', () => {
    expect(validateDraft({ ...minimal, coordinates: '10.6435, 122.2285', coordinatesConfirmed: false }).ok).toBe(true);
    const bad = validateDraft({ ...minimal, coordinates: 'near the gate' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.coordinates).toMatch(/Google Maps link/);
  });

  it('keeps a visible price honest, because the database refuses one with no amount', () => {
    const missing = validateDraft({ ...minimal, priceVisible: true, price: '' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.errors.price).toBeDefined();
    const hidden = validateDraft({ ...minimal, priceVisible: false, price: '' });
    expect(hidden.ok).toBe(true);
    const shown = validateDraft({ ...minimal, priceVisible: true, price: '2,500' });
    expect(shown.ok && shown.input.price_amount).toBe(250000);
  });

  it('still enforces length limits, slot numbers, photo types and the 10-photo cap', () => {
    expect(validateDraft({ ...minimal, title: 'x'.repeat(121) }).ok).toBe(false);
    expect(validateDraft({ ...minimal, slots: '1.5' }).ok).toBe(false);
    expect(validateDraft({ ...minimal, photos: [photo('a', { type: 'image/gif' })] }).ok).toBe(false);
    expect(validateDraft({ ...minimal, photos: Array.from({ length: 11 }, (_, i) => photo(`p${i}`)) }).ok).toBe(false);
    expect(validateDraft({ ...minimal, photos: [photo('a')] }, { existingPhotos: 10 }).ok).toBe(false);
  });

  it('leaves publishing validation unchanged', () => {
    expect(validateListing(complete).ok).toBe(true);
    expect(validateListing({ ...complete, coordinatesConfirmed: false }).ok).toBe(false);
    expect(validateListing({ ...complete, photos: [] }).ok).toBe(false);
  });
});

function createApi(overrides: Partial<PublishApi> = {}) {
  const log: string[] = [];
  const api = {
    create: vi.fn(async () => { log.push('create'); return managed({ id: 'draft-1' }); }),
    update: vi.fn(async () => { log.push('update'); return managed({ id: 'draft-1' }); }),
    upload: vi.fn(async (_id: string, p: PickedPhoto) => { log.push(`upload ${p.key}`); return { id: `stored-${p.key}` }; }),
    removePhoto: vi.fn(async (_id: string, id: string) => { log.push(`remove ${id}`); return { removed: true }; }),
    reorderPhotos: vi.fn(async () => { log.push('reorder'); return managed({ id: 'draft-1' }); }),
    ...overrides,
  };
  return { api, log };
}
const input: ListingInput = { title: 'Room near gate', property_type: 'room', address: '1 Fictional St' };

describe('saving a draft: the create flow (FR9)', () => {
  it('creates a draft with no photos and never publishes', async () => {
    const { api, log } = createApi();
    const result = await saveDraft(input, [], initialProgress, api);
    expect(result.status).toBe('saved');
    expect(log).toEqual(['create']);
    expect(result.progress.draftId).toBe('draft-1');
  });

  it('uploads photos in order when there are some', async () => {
    const { api, log } = createApi();
    const result = await saveDraft(input, [photo('a'), photo('b')], initialProgress, api);
    expect(result.status).toBe('saved');
    expect(log).toEqual(['create', 'upload a', 'upload b']);
    expect(result.progress.uploaded).toEqual({ a: 'stored-a', b: 'stored-b' });
  });

  it('saving again reuses the same draft instead of making a second one, and skips stored photos', async () => {
    const { api, log } = createApi();
    const first = await saveDraft(input, [photo('a')], initialProgress, api);
    log.length = 0;
    const second = await saveDraft(input, [photo('a'), photo('b')], first.progress, api);
    expect(second.status).toBe('saved');
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(log).toEqual(['update', 'upload b', 'reorder']);
  });

  it('removes a photo the owner dropped before saving again', async () => {
    const { api, log } = createApi();
    const first = await saveDraft(input, [photo('a'), photo('b')], initialProgress, api);
    log.length = 0;
    await saveDraft(input, [photo('b')], first.progress, api);
    expect(log).toEqual(['update', 'remove stored-a']);
  });

  it('reports a failed photo, keeps the draft, and retries only that photo', async () => {
    let fail = true;
    const { api, log } = createApi({
      upload: vi.fn(async (_id: string, p: PickedPhoto) => {
        if (p.key === 'b' && fail) throw new BackendError('INVALID_INPUT', 'Use a JPEG, PNG, or WebP photo.');
        log.push(`upload ${p.key}`); return { id: `stored-${p.key}` };
      }),
    });
    const first = await saveDraft(input, [photo('a'), photo('b')], initialProgress, api);
    expect(first).toMatchObject({ status: 'failed', stage: 'photos', photoErrors: { b: 'Use a JPEG, PNG, or WebP photo.' } });
    expect(first.progress.draftId).toBe('draft-1');
    fail = false; log.length = 0;
    const second = await saveDraft(input, [photo('a'), photo('b')], first.progress, api);
    expect(second.status).toBe('saved');
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(log).toEqual(['update', 'upload b', 'reorder']);
  });

  it('reports a failed save with the server message and no draft id', async () => {
    const { api } = createApi({ create: vi.fn(async () => { throw new BackendError('INVALID_INPUT', 'Check the required fields and try again.'); }) });
    const result = await saveDraft(input, [photo('a')], initialProgress, api);
    expect(result).toMatchObject({ status: 'failed', stage: 'save', message: 'Check the required fields and try again.' });
    expect(result.progress.draftId).toBeNull();
    expect(api.upload).not.toHaveBeenCalled();
  });
});

describe('editing a draft (FR10)', () => {
  it('makes the owner check the map pin again before publishing a draft, but not for a live listing', () => {
    const withPin = { latitude: 10.6435, longitude: 122.2285 };
    expect(toListingForm(managed(withPin), {}).coordinatesConfirmed).toBe(false);
    expect(toListingForm(managed({ ...withPin, status: 'published' }), {}).coordinatesConfirmed).toBe(true);
    expect(toListingForm(managed(), {}).coordinates).toBe('');
  });

  it('saves a stored draft with only a title, type and address, but needs everything to publish it', () => {
    const form = toListingForm(managed(), {});
    expect(validateDraft(form, { existingPhotos: 0 }).ok).toBe(true);
    const publish = validateListingDetails(form);
    expect(publish.ok).toBe(false);
    if (!publish.ok) expect(publish.errors.coordinates).toBeDefined();
  });

  it('counts photos already stored on a draft toward the 10-photo cap', () => {
    const form = toListingForm(managed(), {});
    const picked = Array.from({ length: 3 }, (_, index) => photo(`p${index}`));
    expect(validateDraft({ ...form, photos: picked }, { existingPhotos: 7 }).ok).toBe(true);
    const over = validateDraft({ ...form, photos: picked }, { existingPhotos: 8 });
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.errors.photos).toBe('Use up to 10 photos.');
  });
});
