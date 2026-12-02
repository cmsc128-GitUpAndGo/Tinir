import { describe, expect, it } from 'vitest';
import type { Reminder } from '../src/services/contracts';
import { confirmationTimestamp, reminderId, toReminderItems, visibleReminders } from '../src/services/reminders';

function reminder(overrides: Partial<Reminder> = {}): Reminder {
  return {
    listing_id: '7f1c2a9e-3b4d-4c5e-8f90-1a2b3c4d5e6f',
    semester_id: 'sem-1',
    title: 'Sample boarding house',
    created_at: '2026-08-01T00:00:00Z',
    dismissed_at: null,
    ...overrides,
  };
}

describe('availability reminder helpers (Risk 1)', () => {
  it('assigns distinct composite keys per listing and semester', () => {
    const first = reminder({ semester_id: 'sem-1' });
    const next = reminder({ semester_id: 'sem-2' });
    expect(reminderId(first)).toBe('7f1c2a9e-3b4d-4c5e-8f90-1a2b3c4d5e6f:sem-1');
    expect(reminderId(first)).not.toBe(reminderId(next));
    expect(toReminderItems([first, next]).map((item) => item.id)).toEqual([
      '7f1c2a9e-3b4d-4c5e-8f90-1a2b3c4d5e6f:sem-1',
      '7f1c2a9e-3b4d-4c5e-8f90-1a2b3c4d5e6f:sem-2',
    ]);
  });

  it('uses last_confirmed_at when present and falls back to reminder created_at', () => {
    expect(confirmationTimestamp('2026-08-02T12:00:00Z', '2026-08-01T00:00:00Z'))
      .toBe(Date.parse('2026-08-02T12:00:00Z'));
    expect(confirmationTimestamp(null, '2026-08-01T00:00:00Z'))
      .toBe(Date.parse('2026-08-01T00:00:00Z'));
  });

  it('hides confirmed reminders for the same semester while keeping other listings and newer semesters visible', () => {
    const stale = reminder({ listing_id: 'listing-a', semester_id: 'sem-1', created_at: '2026-08-01T00:00:00Z' });
    const rolledOver = reminder({ listing_id: 'listing-a', semester_id: 'sem-2', created_at: '2027-01-15T00:00:00Z' });
    const otherListing = reminder({ listing_id: 'listing-b', semester_id: 'sem-1', created_at: '2026-08-01T00:00:00Z' });

    const confirmedAt = {
      'listing-a': Date.parse('2026-08-02T00:00:00Z'),
    };

    expect(visibleReminders([stale, rolledOver, otherListing], confirmedAt)).toEqual([rolledOver, otherListing]);
  });
});
