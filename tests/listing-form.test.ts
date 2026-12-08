import { describe, expect, it } from 'vitest';
import type { ManagedListing } from '../src/services/contracts';
import {
  emptyListing, parseCoordinates, parseLocation, photoProblem, priceText, stepErrors, toListingForm, validateListing, validateListingDetails,
  type ListingForm, type PickedPhoto,
} from '../src/services/listing-form';

const photo = (patch: Partial<PickedPhoto> = {}): PickedPhoto =>
  ({ key: 'a', uri: 'file:///a.jpg', name: 'a.jpg', type: 'image/jpeg', size: 1000, ...patch });
const valid: ListingForm = {
  ...emptyListing,
  title: '  Room near campus ', type: 'room', address: ' 1 Fake St, Miagao ', coordinates: '10.6435, 122.2285',
  coordinatesConfirmed: true, photos: [photo()],
};
const form = (patch: Partial<ListingForm>): ListingForm => ({ ...valid, ...patch });

describe('listing form (FR9)', () => {
  it('builds a create request with trimmed text and a hidden price by default', () => {
    const result = validateListing(form({ amenityIds: ['b', 'a'] }));
    expect(result).toEqual({
      ok: true,
      input: {
        title: 'Room near campus', property_type: 'room', address: '1 Fake St, Miagao', area: '', description: '', house_rules: '',
        latitude: 10.6435, longitude: 122.2285, price_visible: false, price_amount: null, price_period: 'monthly',
        available_slots: null, availability_status: 'available', amenity_ids: ['a', 'b'],
      },
    });
  });

  it('lets a hidden price be blank, but keeps a valid hidden amount for the owner', () => {
    expect(validateListing(form({ priceVisible: false, price: '' })).ok).toBe(true);
    expect(validateListing(form({ priceVisible: false, price: '3,500' }))).toMatchObject({ ok: true, input: { price_amount: 350000, price_visible: false } });
  });

  it('requires a positive amount when the price is shown', () => {
    expect(validateListing(form({ priceVisible: true, price: '' }))).toMatchObject({ ok: false, errors: { price: expect.any(String) } });
    expect(validateListing(form({ priceVisible: true, price: '0' }))).toMatchObject({ ok: false, errors: { price: expect.any(String) } });
    expect(validateListing(form({ priceVisible: true, price: '2,50' }))).toMatchObject({ ok: false, errors: { price: expect.any(String) } });
    expect(validateListing(form({ priceVisible: true, price: '1000000.01' }))).toMatchObject({ ok: false, errors: { price: expect.any(String) } });
    expect(validateListing(form({ priceVisible: true, price: '2,500.50', pricePeriod: 'semester' })))
      .toMatchObject({ ok: true, input: { price_amount: 250050, price_visible: true, price_period: 'semester' } });
  });

  it('requires title, type, address, confirmed coordinates and a photo', () => {
    const result = validateListing({ ...emptyListing });
    expect(result).toMatchObject({ ok: false, errors: { title: expect.any(String), type: expect.any(String), address: expect.any(String), coordinates: expect.any(String), photos: expect.any(String) } });
    expect(validateListing(form({ coordinatesConfirmed: false }))).toMatchObject({ ok: false, errors: { coordinatesConfirmed: expect.any(String) } });
  });

  it('enforces server length limits and whole-number slots', () => {
    expect(validateListing(form({ title: 'x'.repeat(121) }))).toMatchObject({ ok: false, errors: { title: expect.any(String) } });
    expect(validateListing(form({ address: 'x'.repeat(256) }))).toMatchObject({ ok: false, errors: { address: expect.any(String) } });
    expect(validateListing(form({ description: 'x'.repeat(10001) }))).toMatchObject({ ok: false, errors: { description: expect.any(String) } });
    for (const slots of ['-1', '1.5', 'two', '1000']) expect(validateListing(form({ slots })).ok, slots).toBe(false);
    expect(validateListing(form({ slots: ' 3 ' }))).toMatchObject({ ok: true, input: { available_slots: 3 } });
  });

  it('limits photos to 1–10 supported images', () => {
    const many = Array.from({ length: 11 }, (_, i) => photo({ key: String(i) }));
    expect(validateListing(form({ photos: many }))).toMatchObject({ ok: false, errors: { photos: expect.any(String) } });
    expect(validateListing(form({ photos: [photo({ type: 'image/gif' })] }))).toMatchObject({ ok: false, errors: { photos: expect.any(String) } });
  });
});

describe('listing form when editing (FR10)', () => {
  it('counts photos already on the listing toward the 1–10 rule', () => {
    expect(validateListing(form({ photos: [] }))).toMatchObject({ ok: false, errors: { photos: 'Add at least one photo.' } });
    expect(validateListing(form({ photos: [] }), { existingPhotos: 3 }).ok).toBe(true);
    const many = Array.from({ length: 4 }, (_, i) => photo({ key: String(i) }));
    expect(validateListing(form({ photos: many }), { existingPhotos: 7 })).toMatchObject({ ok: false, errors: { photos: 'Use up to 10 photos.' } });
    expect(validateListing(form({ photos: many }), { existingPhotos: 6 }).ok).toBe(true);
  });
});

describe('coordinates', () => {
  it('reads a pasted latitude, longitude pair', () => {
    expect(parseCoordinates('10.643500, 122.228500')).toEqual({ latitude: 10.6435, longitude: 122.2285 });
    expect(parseCoordinates(' -10.5 122 ')).toEqual({ latitude: -10.5, longitude: 122 });
  });

  it('rounds 7+ decimal coordinates copied from map apps to 6 decimals', () => {
    expect(parseCoordinates('10.6435126, 122.2285984')).toEqual({ latitude: 10.643513, longitude: 122.228598 });
    expect(parseCoordinates('-10.12345678, 122.98765432')).toEqual({ latitude: -10.123457, longitude: 122.987654 });
    expect(parseCoordinates('-0.0000001, 0.0000001')).toEqual({ latitude: 0, longitude: 0 });
  });

  it('rejects out-of-range and malformed values', () => {
    for (const text of ['', '91, 0', '90.0000001, 0', '0, 181', '10', '10, 20, 30', 'abc, def', '1e1, 2']) {
      expect(parseCoordinates(text), text).toBeNull();
    }
  });
});

describe('photo rules', () => {
  it('accepts JPEG, PNG and WebP up to 5 MB', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) expect(photoProblem({ type, size: 5 * 1024 * 1024 })).toBeNull();
    expect(photoProblem({ type: 'image/jpeg', size: null })).toBeNull();
  });

  it('rejects other types and oversized files', () => {
    expect(photoProblem({ type: 'image/heic', size: 10 })).toMatch(/JPG, PNG, or WebP/);
    expect(photoProblem({ type: 'image/png', size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/);
  });
});

describe('map links (FR9)', () => {
  it('reads plain coordinates as before', () => {
    expect(parseLocation('10.6435, 122.2285')).toEqual({ latitude: 10.6435, longitude: 122.2285 });
  });

  it('reads the pin from full Google Maps and Apple Maps links', () => {
    expect(parseLocation('https://www.google.com/maps/place/UPV/@10.6435123,122.2285987,17z/data=!3m1')).toEqual({ latitude: 10.643512, longitude: 122.228599 });
    expect(parseLocation('https://www.google.com/maps/place/X/data=!4m6!3d10.643!4d122.228!16s')).toEqual({ latitude: 10.643, longitude: 122.228 });
    expect(parseLocation('https://www.google.com/maps/search/?api=1&query=10.6435,122.2285')).toEqual({ latitude: 10.6435, longitude: 122.2285 });
    expect(parseLocation('https://maps.apple.com/?ll=10.6435,122.2285&q=Room')).toEqual({ latitude: 10.6435, longitude: 122.2285 });
    expect(parseLocation('https://maps.google.com/?q=10.6435%2C122.2285')).toEqual({ latitude: 10.6435, longitude: 122.2285 });
    expect(parseLocation('https://maps.google.com/?q=10.6435,%20122.2285')).toEqual({ latitude: 10.6435, longitude: 122.2285 });
    expect(parseLocation('https://maps.google.com/?q=10.6435%2C+122.2285')).toEqual({ latitude: 10.6435, longitude: 122.2285 });
    expect(parseLocation('https://maps.google.com/?q=10.6435,+122.2285')).toEqual({ latitude: 10.6435, longitude: 122.2285 });
    expect(parseLocation('https://maps.google.com/?q=90.0000004%2C%20122.2285')).toBeNull();
    expect(parseLocation('https://maps.google.com/?q=10.6435%2C%20-180.0000004')).toBeNull();
  });

  it('rejects short links, out-of-range pins and other text', () => {
    for (const text of ['https://maps.app.goo.gl/AbC123', 'https://maps.google.com/?q=95.1,122.2', 'Miagao', '']) {
      expect(parseLocation(text), text).toBeNull();
    }
    expect(validateListing(form({ coordinates: 'https://maps.app.goo.gl/AbC123' })))
      .toMatchObject({ ok: false, errors: { coordinates: expect.stringMatching(/maps\.app\.goo\.gl/) } });
  });

  it('accepts a pasted link in the form', () => {
    const link = 'https://www.google.com/maps/@10.6435,122.2285,17z';
    expect(validateListing(form({ coordinates: link }))).toMatchObject({ ok: true, input: { latitude: 10.6435, longitude: 122.2285 } });
  });
});

describe('form steps and editing (FR9, FR10)', () => {
  it('checks details without photos for an edit', () => {
    expect(validateListingDetails(form({ photos: [] })).ok).toBe(true);
    expect(validateListing(form({ photos: [] }))).toMatchObject({ ok: false, errors: { photos: expect.any(String) } });
  });

  it('keeps only the errors that belong to a step', () => {
    const result = validateListing({ ...emptyListing });
    if (result.ok) throw new Error('expected errors');
    expect(Object.keys(stepErrors(result.errors, 0)).sort()).toEqual(['title', 'type']);
    expect(Object.keys(stepErrors(result.errors, 1)).sort()).toEqual(['address', 'coordinates']);
    expect(stepErrors(result.errors, 2)).toEqual({});
    expect(Object.keys(stepErrors(result.errors, 3))).toEqual(['photos']);
  });

  it('formats centavos for the price field', () => {
    expect(priceText(250000)).toBe('2,500');
    expect(priceText(250050)).toBe('2,500.50');
    expect(priceText(null)).toBe('');
  });

  it('turns a stored listing into an edit form that validates unchanged', () => {
    const stored: ManagedListing = {
      id: 'l1', title: 'Room', property_type: 'room', area: 'Sapa', price_visible: false, price_amount: 350000, price_period: 'semester',
      availability_status: 'full', photos: [{ id: 'p', sort_order: 0 }], amenities: ['Wi-Fi', 'Unknown'], created_at: '', updated_at: '',
      address: '1 Fake St', description: 'Quiet', house_rules: 'No pets', latitude: 10.6435, longitude: 122.2285, available_slots: 0,
      last_confirmed_at: null, owner_id: 'o', status: 'published',
    };
    const edit = toListingForm(stored, { 'Wi-Fi': 'wifi-id' });
    expect(edit).toMatchObject({
      coordinates: '10.643500, 122.228500', coordinatesConfirmed: true, price: '3,500', pricePeriod: 'semester', slots: '0',
      availability: 'full', amenityIds: ['wifi-id'], priceVisible: false,
    });
    expect(validateListingDetails(edit)).toMatchObject({ ok: true, input: { price_amount: 350000, available_slots: 0, latitude: 10.6435 } });
  });
});
