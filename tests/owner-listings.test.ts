import { describe, expect, it, vi } from 'vitest';

import type { ManagedListing, Page, PageRequest } from '../src/services/contracts';
import { findOwnListing, listingTabs, manageSummary } from '../src/services/owner-listings';

const listing = (overrides: Partial<ManagedListing> = {}): ManagedListing => ({
  id: 'a', title: 'Room', property_type: 'room', area: 'Sapa', price_visible: true, price_amount: 270000, price_period: 'semester',
  availability_status: 'available', photos: [], amenities: [], created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z',
  address: '1 Fake St', description: '', house_rules: '', latitude: null, longitude: null, available_slots: null,
  last_confirmed_at: null, owner_id: 'o', status: 'published', ...overrides,
});

describe('listingTabs (FR10)', () => {
  it('splits listings into published and unpublished, drafts before ones taken down', () => {
    const tabs = listingTabs([
      listing({ id: 'p1' }), listing({ id: 'x1', status: 'archived' }), listing({ id: 'd1', status: 'draft' }), listing({ id: 'p2' }),
      listing({ id: 'd2', status: 'draft' }),
    ]);
    expect(tabs.published.map((item) => item.id)).toEqual(['p1', 'p2']);
    expect(tabs.unpublished.map((item) => item.id)).toEqual(['d1', 'd2', 'x1']);
    expect(listingTabs([])).toEqual({ published: [], unpublished: [] });
  });
});

describe('manageSummary (FR10)', () => {
  it('leads with the price and marks a hidden one', () => {
    expect(manageSummary(listing())).toBe('₱2,700 / sem');
    expect(manageSummary(listing({ price_visible: false, price_period: 'monthly' }))).toBe('₱2,700 / mo (hidden)');
    expect(manageSummary(listing({ price_amount: null }))).toBe('No price');
  });
  it('adds open slots or Full for published listings', () => {
    expect(manageSummary(listing({ available_slots: 1 }))).toBe('₱2,700 / sem · 1 slot open');
    expect(manageSummary(listing({ available_slots: 3 }))).toBe('₱2,700 / sem · 3 slots open');
    expect(manageSummary(listing({ availability_status: 'full', available_slots: 3 }))).toBe('₱2,700 / sem · Full');
  });
  it('names drafts and listings taken down', () => {
    expect(manageSummary(listing({ status: 'draft' }))).toMatch(/^Draft · edited /);
    expect(manageSummary(listing({ status: 'archived' }))).toBe('Taken down · ₱2,700 / sem');
  });
});

describe('findOwnListing (FR10)', () => {
  const TARGET_ID = '7f1c2a9e-3b4d-4c5e-8f90-1a2b3c4d5e6f';
  const MISSING_ID = '11111111-2222-4333-8444-555555555555';
  const pages = (rows: ManagedListing[][]) => vi.fn(async ({ page = 1, page_size = 50 }: PageRequest): Promise<Page<ManagedListing>> =>
    ({ items: rows[page - 1] ?? [], page, page_size }));

  it('pages through the owner’s listings until it finds the ID', async () => {
    const full = Array.from({ length: 50 }, (_, i) => listing({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` }));
    const own = pages([full, [listing({ id: TARGET_ID, title: 'Found' })]]);
    await expect(findOwnListing(TARGET_ID, own)).resolves.toMatchObject({ title: 'Found' });
    expect(own).toHaveBeenCalledTimes(2);
  });
  it('stops at a short page and resolves null when the listing isn’t there', async () => {
    const own = pages([[listing({ id: TARGET_ID })]]);
    await expect(findOwnListing(MISSING_ID, own)).resolves.toBeNull();
    expect(own).toHaveBeenCalledTimes(1);
  });
  it('returns null immediately without paging for malformed IDs', async () => {
    const own = pages([[listing({ id: TARGET_ID })]]);
    await expect(findOwnListing('not-a-uuid', own)).resolves.toBeNull();
    await expect(findOwnListing('', own)).resolves.toBeNull();
    await expect(findOwnListing("1' or '1'='1", own)).resolves.toBeNull();
    expect(own).not.toHaveBeenCalled();
  });
  it('passes server failures on', async () => {
    await expect(findOwnListing(TARGET_ID, async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  });
});
