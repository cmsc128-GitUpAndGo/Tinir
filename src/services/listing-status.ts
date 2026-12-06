import type { ManagedListing } from './contracts';

export type ListingStatus = ManagedListing['status'];

export interface StatusInfo {
  /** The badge text. Colour is never the only signal (NFR11). */
  label: string;
  /** One line telling the owner what the status means for students. */
  summary: string;
}

const INFO: Record<ListingStatus, StatusInfo> = {
  draft: { label: 'Draft', summary: 'Only you can see this. Students can’t find it until you publish it.' },
  published: { label: 'Published', summary: 'Live. Students can find, save and ask about it.' },
  archived: { label: 'Archived', summary: 'Hidden from students and can’t be edited or restored.' },
};

/** What an owner sees on My listings for each stage of a listing (FR10). */
export const statusInfo = (status: ListingStatus): StatusInfo => INFO[status];

/** Screen-reader text for a listing card, so the stage is announced before the card itself. */
export const statusAnnouncement = (status: ListingStatus): string => `${INFO[status].label} listing. ${INFO[status].summary}`;
