import { describe, expect, it } from 'vitest';
import { statusAnnouncement, statusInfo } from '../src/services/listing-status';

describe('listing stages on My listings (FR10)', () => {
  it('gives each stage its own label and plain-language meaning', () => {
    expect(statusInfo('draft').label).toBe('Draft');
    expect(statusInfo('published').label).toBe('Published');
    expect(statusInfo('archived').label).toBe('Archived');
    const summaries = new Set(['draft', 'published', 'archived'].map((s) => statusInfo(s as 'draft').summary));
    expect(summaries.size).toBe(3);
  });

  it('tells the owner whether students can see the listing', () => {
    expect(statusInfo('draft').summary).toMatch(/Only you/);
    expect(statusInfo('published').summary).toMatch(/Live/);
    expect(statusInfo('archived').summary).toMatch(/Hidden from students/);
  });

  it('announces the stage first for screen readers', () => {
    expect(statusAnnouncement('draft')).toBe('Draft listing. Only you can see this. Students can’t find it until you publish it.');
  });
});
