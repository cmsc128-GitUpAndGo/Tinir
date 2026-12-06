import { describe, expect, it } from 'vitest';
import { listingsVersion, markListingsChanged, takeListingNotice } from '../src/services/listing-changes';

describe('listing changes (FR10)', () => {
  it('moves the version on every change, so open screens know to reload', () => {
    const before = listingsVersion();
    markListingsChanged();
    expect(listingsVersion()).toBe(before + 1);
    markListingsChanged('l1', 'Changes saved.');
    expect(listingsVersion()).toBe(before + 2);
  });

  it('hands out a listing’s notice once', () => {
    markListingsChanged('l2', 'Archived.');
    expect(takeListingNotice('l2')).toBe('Archived.');
    expect(takeListingNotice('l2')).toBeNull();
    expect(takeListingNotice('never-changed')).toBeNull();
  });
});
