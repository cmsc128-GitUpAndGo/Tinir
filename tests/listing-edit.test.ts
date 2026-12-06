import { describe, expect, it } from 'vitest';
import type { ManagedListing, Page } from '../src/services/contracts';
import { amenityIdsFor, canArchive, canEdit, changedFields, findOwnListing, formFromListing, inputFromListing, pesosText } from '../src/services/listing-edit';
import { validateListing } from '../src/services/listing-form';

const reference = [{ id: 'a1', name: 'WiFi' }, { id: 'a2', name: 'Laundry' }, { id: 'a3', name: 'Kitchen' }];

const listing = (overrides: Partial<ManagedListing> = {}): ManagedListing => ({
  id: 'l1', owner_id: 'o1', status: 'published', title: 'Quiet room', property_type: 'room', area: 'Sapa',
  address: '1 Fictional St', description: 'Near the gate.', house_rules: 'No pets', latitude: 10.6435, longitude: 122.2285,
  price_visible: true, price_amount: 250050, price_period: 'monthly', available_slots: 2, availability_status: 'available',
  photos: [{ id: 'p1', sort_order: 0 }, { id: 'p2', sort_order: 1 }], amenities: ['Laundry', 'WiFi'],
  last_confirmed_at: null, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-02T00:00:00Z',
  ...overrides,
});

describe('editing a listing: prefilled values (FR10)', () => {
  it('turns centavos back into the text an owner types', () => {
    expect(pesosText(250000)).toBe('2500');
    expect(pesosText(250050)).toBe('2500.50');
    expect(pesosText(250005)).toBe('2500.05');
    expect(pesosText(null)).toBe('');
    expect(pesosText(undefined)).toBe('');
  });

  it('maps amenity names to ids and ignores unknown names', () => {
    expect(amenityIdsFor(['WiFi', 'Kitchen', 'Gone'], reference)).toEqual(['a1', 'a3']);
  });

  it('fills the form with the current values and keeps a confirmed map pin', () => {
    const form = formFromListing(listing(), reference);
    expect(form).toMatchObject({
      title: 'Quiet room', type: 'room', address: '1 Fictional St', area: 'Sapa', houseRules: 'No pets',
      coordinates: '10.6435, 122.2285', coordinatesConfirmed: true, priceVisible: true, price: '2500.50',
      pricePeriod: 'monthly', slots: '2', availability: 'available', photos: [],
    });
    expect(form.amenityIds.sort()).toEqual(['a1', 'a2']);
  });

  it('keeps a hidden price so the owner can still see and change it', () => {
    const form = formFromListing(listing({ price_visible: false, price_amount: 300000 }), reference);
    expect(form.priceVisible).toBe(false);
    expect(form.price).toBe('3000');
  });

  it('asks for the pin again when the listing has no coordinates', () => {
    const form = formFromListing(listing({ latitude: null, longitude: null }), reference);
    expect(form.coordinates).toBe('');
    expect(form.coordinatesConfirmed).toBe(false);
  });

  it('an untouched form passes the same checks as a new listing and changes nothing', () => {
    const current = listing();
    const form = formFromListing(current, reference);
    const checked = validateListing({ ...form, photos: [{ key: 'k', uri: 'u', name: 'n.jpg', type: 'image/jpeg', size: 1 }] });
    if (!checked.ok) throw new Error(JSON.stringify(checked.errors));
    expect(changedFields(inputFromListing(current, reference), checked.input)).toEqual({});
  });
});

describe('editing a listing: what changed', () => {
  const before = inputFromListing(listing(), reference);

  it('reports only the fields that differ', () => {
    expect(changedFields(before, { ...before, title: 'Sunny room', price_amount: 260000 })).toEqual({ title: 'Sunny room', price_amount: 260000 });
  });

  it('reports a price visibility change on its own', () => {
    expect(changedFields(before, { ...before, price_visible: false })).toEqual({ price_visible: false });
  });

  it('reports availability and slot changes', () => {
    expect(changedFields(before, { ...before, availability_status: 'full', available_slots: 0 })).toEqual({ availability_status: 'full', available_slots: 0 });
  });

  it('treats the same amenities in another order as unchanged, and sends the full list when it changes', () => {
    expect(changedFields(before, { ...before, amenity_ids: ['a2', 'a1'] })).toEqual({});
    expect(changedFields(before, { ...before, amenity_ids: ['a1'] })).toEqual({ amenity_ids: ['a1'] });
  });

  it('can clear a slot count back to unknown', () => {
    expect(changedFields(before, { ...before, available_slots: null })).toEqual({ available_slots: null });
  });
});

describe('who can edit and archive', () => {
  it('edits only published listings; there is no draft editing', () => {
    expect(canEdit({ status: 'published' })).toBe(true);
    expect(canEdit({ status: 'draft' })).toBe(false);
    expect(canEdit({ status: 'archived' })).toBe(false);
  });

  it('archives anything that is not archived yet, including a stray unfinished listing', () => {
    expect(canArchive({ status: 'published' })).toBe(true);
    expect(canArchive({ status: 'draft' })).toBe(true);
    expect(canArchive({ status: 'archived' })).toBe(false);
  });
});

describe('finding one of the owner’s own listings', () => {
  const many = (start: number, count: number) => Array.from({ length: count }, (_, i) => listing({ id: `l${start + i}` }));
  const pages = (all: ManagedListing[]) => async ({ page = 1, page_size = 50 }): Promise<Page<ManagedListing>> =>
    ({ items: all.slice((page - 1) * page_size, page * page_size), page, page_size });

  it('finds a listing on a later page', async () => {
    expect((await findOwnListing('l60', pages(many(0, 75))))?.id).toBe('l60');
  });

  it('returns null for an ID the owner does not have, such as another owner’s listing', async () => {
    expect(await findOwnListing('someone-elses', pages(many(0, 75)))).toBeNull();
    expect(await findOwnListing('l1', pages([]))).toBeNull();
  });
});
