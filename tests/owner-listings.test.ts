import { describe, expect, it, vi } from 'vitest';

import type { ManagedListing, Page, PageRequest } from '../src/services/contracts';
import { findOwnListing, manageSummary, statusCounts } from '../src/services/owner-listings';

const listing = (overrides: Partial<ManagedListing> = {}): ManagedListing => ({
  id: 'a', title: 'Room', property_type: 'room', area: 'Sapa', price_visible: true, price_amount: 270000, price_period: 'semester',
  availability_status: 'available', photos: [], amenities: [], created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-02T00:00:00Z',
  address: '1 Fake St', description: '', house_rules: '', latitude: null, longitude: null, available_slots: null,
  last_confirmed_at: null, owner_id: 'o', status: 'published', ...overrides,
});

describe('statusCounts (FR10)', () => {
  it('counts loaded listings by status', () => {
    expect(statusCounts([listing(), listing({ status: 'draft' }), listing(), listing({ status: 'archived' })]))
      .toEqual({ published: 2, draft: 1, archived: 1 });
    expect(statusCounts([])).toEqual({ published: 0, draft: 0, archived: 0 });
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
  it('names drafts and archived listings', () => {
    expect(manageSummary(listing({ status: 'draft' }))).toMatch(/^Draft · edited /);
    expect(manageSummary(listing({ status: 'archived' }))).toBe('Archived · ₱2,700 / sem');
  });
});

describe('findOwnListing (FR10)', () => {
  const pages = (rows: ManagedListing[][]) => vi.fn(async ({ page = 1, page_size = 50 }: PageRequest): Promise<Page<ManagedListing>> =>
    ({ items: rows[page - 1] ?? [], page, page_size }));

  it('pages through the owner’s listings until it finds the ID', async () => {
    const full = Array.from({ length: 50 }, (_, i) => listing({ id: `p1-${i}` }));
    const own = pages([full, [listing({ id: 'target', title: 'Found' })]]);
    await expect(findOwnListing('target', own)).resolves.toMatchObject({ title: 'Found' });
    expect(own).toHaveBeenCalledTimes(2);
  });
  it('stops at a short page and resolves null when the listing isn’t there', async () => {
    const own = pages([[listing({ id: 'other' })]]);
    await expect(findOwnListing('missing', own)).resolves.toBeNull();
    expect(own).toHaveBeenCalledTimes(1);
  });
  it('passes server failures on', async () => {
    await expect(findOwnListing('x', async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  });
});
