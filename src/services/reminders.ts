import type { Reminder } from './contracts';

export type ReminderItem = Reminder & { id: string };

/** Stable composite key for a listing reminder in a given semester (Risk 1). */
export function reminderId(reminder: Pick<Reminder, 'listing_id' | 'semester_id'>): string {
  return `${reminder.listing_id}:${reminder.semester_id}`;
}

export function toReminderItems(items: readonly Reminder[]): ReminderItem[] {
  return items.map((item) => ({ ...item, id: reminderId(item) }));
}

/** Records the confirmation timestamp used to hide already-confirmed reminders if a refresh fails. */
export function confirmationTimestamp(lastConfirmedAt: string | null, fallbackCreatedAt: string): number {
  return Date.parse(lastConfirmedAt ?? fallbackCreatedAt);
}

/** Keeps reminders that have not been confirmed yet, including a newer-semester reminder created after confirmation. */
export function visibleReminders<T extends Pick<Reminder, 'listing_id' | 'created_at'>>(
  items: readonly T[],
  confirmedAt: Readonly<Record<string, number>>,
): T[] {
  return items.filter((item) => {
    const confirmed = confirmedAt[item.listing_id];
    return confirmed === undefined || Date.parse(item.created_at) > confirmed;
  });
}
