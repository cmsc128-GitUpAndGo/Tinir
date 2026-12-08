import { describe, expect, it } from 'vitest';

import { movePhoto } from '../src/services/photo-order';

describe('movePhoto (FR9, FR10)', () => {
  it('moves a photo one place either way', () => {
    expect(movePhoto(['a', 'b', 'c'], 1, 0)).toEqual(['b', 'a', 'c']);
    expect(movePhoto(['a', 'b', 'c'], 1, 2)).toEqual(['a', 'c', 'b']);
  });

  it('makes any photo the cover and keeps the rest in order', () => {
    expect(movePhoto(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('leaves the order alone for a move off either end, and never changes the input', () => {
    const photos = ['a', 'b'];
    expect(movePhoto(photos, 0, -1)).toEqual(['a', 'b']);
    expect(movePhoto(photos, 1, 2)).toEqual(['a', 'b']);
    expect(movePhoto(photos, 0, 1)).toEqual(['b', 'a']);
    expect(photos).toEqual(['a', 'b']);
  });

  it('returns the original order unchanged for NaN or non-integer indices', () => {
    const photos = ['a', 'b', 'c'];
    expect(movePhoto(photos, Number.NaN, 1)).toEqual(['a', 'b', 'c']);
    expect(movePhoto(photos, 0, Number.NaN)).toEqual(['a', 'b', 'c']);
    expect(movePhoto(photos, 0.5, 2)).toEqual(['a', 'b', 'c']);
    expect(movePhoto(photos, 0, 1.5)).toEqual(['a', 'b', 'c']);
    expect(movePhoto(photos, Number.POSITIVE_INFINITY, 0)).toEqual(['a', 'b', 'c']);
    expect(photos).toEqual(['a', 'b', 'c']);
  });
});
