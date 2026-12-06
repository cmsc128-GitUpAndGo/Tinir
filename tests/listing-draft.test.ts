import { describe, expect, it, vi } from 'vitest';
import type { ListingInput, ManagedListing } from '../src/services/contracts';
import { BackendError } from '../src/services/errors';
import { canArchive, canEdit, formFromListing, initialEditProgress, inputFromListing, isDraft, photoPlanProblem, saveListingEdit, type EditApi } from '../src/services/listing-edit';
import { emptyListing, validateDraft, validateListing, type ListingForm, type PickedPhoto } from '../src/services/listing-form';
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
    if (!bad.ok) expect(bad.errors.coordinates).toMatch(/latitude and longitude/);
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
    expect(log).toEqual(['update', 'upload b']);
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
    expect(log).toEqual(['update', 'upload b']);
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
  it('a draft can be edited and archived, and is recognised as a draft', () => {
    expect(canEdit(managed())).toBe(true);
    expect(canArchive(managed())).toBe(true);
    expect(isDraft(managed())).toBe(true);
    expect(isDraft(managed({ status: 'published' }))).toBe(false);
  });

  it('makes the owner check the map pin again before publishing a draft, but not for a live listing', () => {
    const withPin = { latitude: 10.6435, longitude: 122.2285 };
    expect(formFromListing(managed(withPin), []).coordinatesConfirmed).toBe(false);
    expect(formFromListing(managed({ ...withPin, status: 'published' }), []).coordinatesConfirmed).toBe(true);
    expect(formFromListing(managed(), []).coordinates).toBe('');
  });

  it('allows a draft with no photos, but not a live listing, and still caps at 10', () => {
    expect(photoPlanProblem({ existing: 1, removing: 1, adding: 0 })).toBe('Add at least one photo.');
    expect(photoPlanProblem({ existing: 1, removing: 1, adding: 0, draft: true })).toBeNull();
    expect(photoPlanProblem({ existing: 8, removing: 0, adding: 3, draft: true })).toBe('Use up to 10 photos.');
  });

  function editApi(overrides: Partial<EditApi> = {}) {
    const log: string[] = [];
    const api: EditApi = {
      update: vi.fn(async (_id: string, changes: object) => { log.push(`update ${Object.keys(changes).sort().join(',')}`); return managed(); }),
      upload: vi.fn(async (_id: string, p: PickedPhoto) => { log.push(`upload ${p.key}`); return { id: `stored-${p.key}` }; }),
      removePhoto: vi.fn(async (_id: string, id: string) => { log.push(`remove ${id}`); return { removed: true }; }),
      publish: vi.fn(async () => { log.push('publish'); return managed({ status: 'published' }); }),
      ...overrides,
    };
    return { api, log };
  }
  const draft = managed();
  const before = inputFromListing(draft, []);
  const edited = { ...before, title: 'Better title', latitude: 10.6435, longitude: 122.2285 };

  it('saves changes without publishing', async () => {
    const { api, log } = editApi();
    const result = await saveListingEdit(draft, before, edited, { remove: [], add: [] }, initialEditProgress, api);
    expect(result).toMatchObject({ status: 'saved', published: false });
    expect(log).toEqual(['update latitude,longitude,title']);
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('publishes last: details, then photos, then publish', async () => {
    const { api, log } = editApi();
    const result = await saveListingEdit(draft, before, edited, { remove: [], add: [photo('a')] }, initialEditProgress, api, () => {}, { publish: true });
    expect(result).toMatchObject({ status: 'saved', published: true });
    expect(log).toEqual(['update latitude,longitude,title', 'upload a', 'publish']);
  });

  it('publishes a draft with no edits at all', async () => {
    const { api, log } = editApi();
    const result = await saveListingEdit(managed({ photos: [{ id: 'p1', sort_order: 0 }] }), before, before, { remove: [], add: [] }, initialEditProgress, api, () => {}, { publish: true });
    expect(result).toMatchObject({ status: 'saved', published: true });
    expect(log).toEqual(['publish']);
  });

  it('does not publish when a photo fails, and says the changes are saved', async () => {
    const { api } = editApi({ upload: vi.fn(async () => { throw new BackendError('INVALID_INPUT', 'Bad photo.'); }) });
    const result = await saveListingEdit(draft, before, edited, { remove: [], add: [photo('a')] }, initialEditProgress, api, () => {}, { publish: true });
    expect(result).toMatchObject({ status: 'failed', stage: 'photos' });
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('keeps everything saved and stays a draft when the publish step is refused', async () => {
    const { api, log } = editApi({ publish: vi.fn(async () => { throw new BackendError('INVALID_INPUT', 'Upload at least one photo before publishing.'); }) });
    const result = await saveListingEdit(draft, before, edited, { remove: [], add: [] }, initialEditProgress, api, () => {}, { publish: true });
    expect(result).toMatchObject({ status: 'failed', stage: 'publish' });
    if (result.status === 'failed') expect(result.message).toBe('Upload at least one photo before publishing. Your changes are saved and the listing is still a draft.');
    expect(log).toEqual(['update latitude,longitude,title']);
  });

  it('reports a missing publish call instead of silently saving', async () => {
    const { api } = editApi({ publish: undefined });
    const result = await saveListingEdit(draft, before, before, { remove: [], add: [] }, initialEditProgress, api, () => {}, { publish: true });
    expect(result).toMatchObject({ status: 'failed', stage: 'publish' });
  });
});
