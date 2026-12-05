import { describe, expect, it } from 'vitest';
import type { Decision, Inquiry } from '../src/services/contracts';
import {
  decisionLabel,
  decisionTone,
  inquiryFeedKey,
  inquiryTimeline,
  QUESTION_MAX,
  sendFailure,
  validateQuestion,
} from '../src/services/inquiry';
import { feedReducer, initialFeed, type FeedState } from '../src/services/listing-feed';

const inquiry = (id: string, status: Decision = 'pending'): Inquiry => ({
  id,
  listing_id: 'listing-1',
  student_id: 'student-1',
  type: 'interest',
  message: null,
  status,
  read_at: null,
  created_at: '2026-11-18T02:00:00Z',
  status_updated_at: '2026-11-19T02:00:00Z',
  listing_title: 'Miagao Room',
});

describe('inquiry decision badges and tracking (FR8)', () => {
  it('labels and normalizes each decision and never invents one', () => {
    expect(decisionLabel('pending')).toBe('Pending');
    expect(decisionLabel('accepted')).toBe('Accepted');
    expect(decisionLabel('rejected')).toBe('Rejected');
    expect(decisionLabel('reserved' as Decision)).toBe('Pending');

    expect(decisionTone('pending')).toBe('pending');
    expect(decisionTone('accepted')).toBe('accepted');
    expect(decisionTone('rejected')).toBe('rejected');
    expect(decisionTone('reserved' as Decision)).toBe('pending');
  });

  it('shows decision date only for Accepted/Rejected and ignores unknown or pending statuses', () => {
    const pendingLine = inquiryTimeline(inquiry('a', 'pending'));
    expect(pendingLine).toMatch(/^Sent /);
    expect(pendingLine).not.toContain('·');

    const unknownLine = inquiryTimeline(inquiry('a', 'reserved' as Decision));
    expect(unknownLine).toBe(pendingLine);

    expect(inquiryTimeline(inquiry('a', 'accepted'))).toMatch(/^Sent .+ · Accepted .+$/);
    expect(inquiryTimeline(inquiry('a', 'rejected'))).toMatch(/^Sent .+ · Rejected .+$/);
  });

  it('isolates inquiry feeds by both account ID and role', () => {
    const studentA = inquiryFeedKey({ id: 'student-a', role: 'student' });
    const studentB = inquiryFeedKey({ id: 'student-b', role: 'student' });
    const ownerA = inquiryFeedKey({ id: 'student-a', role: 'owner' });
    expect(studentA).not.toBe(studentB);
    expect(studentA).not.toBe(ownerA);
  });

  it('refreshes stored decisions across loaded pages on refocus without dropping page 2', () => {
    let state: FeedState<Inquiry> = feedReducer(initialFeed, {
      type: 'page',
      page: { items: [inquiry('1', 'pending'), inquiry('2', 'pending')], page: 1, page_size: 2 },
    });
    state = feedReducer(state, {
      type: 'page',
      page: { items: [inquiry('3', 'pending')], page: 2, page_size: 2 },
    });
    state = feedReducer(state, { type: 'start', mode: 'revalidating' });
    state = feedReducer(state, {
      type: 'replace-pages',
      pages: [
        { items: [inquiry('1', 'accepted'), inquiry('2', 'pending')], page: 1, page_size: 2 },
        { items: [inquiry('3', 'rejected')], page: 2, page_size: 2 },
      ],
    });
    expect(state.items.map((item) => [item.id, item.status])).toEqual([
      ['1', 'accepted'],
      ['2', 'pending'],
      ['3', 'rejected'],
    ]);
    expect(state.page).toBe(2);
    expect(state.hasMore).toBe(false);
  });
});

describe('sending an inquiry (FR7, NFR12)', () => {
  it('requires a question with content and trims it', () => {
    expect(validateQuestion('  Is water included?  ')).toEqual({ ok: true, value: 'Is water included?' });
    expect(validateQuestion('')).toMatchObject({ ok: false });
    expect(validateQuestion(' \n\t ')).toMatchObject({ ok: false });
  });

  it('enforces the server message limit', () => {
    expect(validateQuestion('a'.repeat(QUESTION_MAX)).ok).toBe(true);
    expect(validateQuestion('a'.repeat(QUESTION_MAX + 1))).toMatchObject({ ok: false });
  });

  it('explains failures without raw diagnostics', () => {
    expect(sendFailure({ message: '{"code":"NOT_FOUND","message":"Listing not found."}' })).toMatch(/no longer available/);
    expect(sendFailure({ message: '{"code":"RATE_LIMITED","message":"Too many requests. Try again in a minute."}' })).toMatch(/Try again/);
    expect(sendFailure({ message: '{"code":"EMAIL_UNVERIFIED","message":"Verify your email before continuing."}' })).toMatch(/Verify your email/);
    expect(sendFailure({ message: 'duplicate key value violates unique constraint "one_pending_interest"', code: 'XX000' }))
      .not.toContain('one_pending_interest');
  });
});
