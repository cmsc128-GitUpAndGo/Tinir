import type { Decision, Inquiry, Profile } from './contracts';
import { backendError } from './errors';
import { formatDate } from './listing-format';

const DECISIONS: Record<Decision, string> = { pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected' };

/** FR8: normalize an owner decision so unknown values fall back to Pending rather than inventing a decision. */
export function decisionTone(status: Decision): Decision {
  return status in DECISIONS ? status : 'pending';
}

/** FR8: the badge text for an owner's decision. Unknown values read as Pending rather than as a decision. */
export function decisionLabel(status: Decision): string {
  return DECISIONS[decisionTone(status)];
}

/** FR8: sent/decided timeline for an inquiry row. Reading (`read_at`) is never treated as a decision. */
export function inquiryTimeline(inquiry: Pick<Inquiry, 'created_at' | 'status' | 'status_updated_at'>): string {
  const tone = decisionTone(inquiry.status);
  const sent = formatDate(inquiry.created_at);
  const decided = tone !== 'pending' ? formatDate(inquiry.status_updated_at) : '';
  return `Sent ${sent}${decided ? ` · ${DECISIONS[tone]} ${decided}` : ''}`;
}

/** Isolates inquiry feeds by both account ID and role so switching accounts resets loaded records. */
export function inquiryFeedKey(profile: Pick<Profile, 'id' | 'role'>): string {
  return `${profile.id}:${profile.role}`;
}

/** The server's limit on an inquiry message (app_private.inquiries.message). */
export const QUESTION_MAX = 4000;

/** FR7: a question must say something; the server applies the same rule. */
export function validateQuestion(message: string): { ok: true; value: string } | { ok: false; error: string } {
  const value = message.trim();
  if (!value) return { ok: false, error: 'Write your question before sending.' };
  if (value.length > QUESTION_MAX) return { ok: false, error: `Keep your question under ${QUESTION_MAX.toLocaleString('en-PH')} characters.` };
  return { ok: true, value };
}

/** What a failed send tells the student. Their typed question is kept by the caller (FR7, NFR12). */
export function sendFailure(error: unknown): string {
  const failure = backendError(error).error;
  switch (failure.code) {
    case 'NOT_FOUND': return 'This listing is no longer available, so the inquiry wasn’t sent.';
    case 'EMAIL_UNVERIFIED': return 'Verify your email before sending inquiries.';
    case 'UNAUTHENTICATED': return 'Your session ended. Log in again to send this inquiry.';
    default: return failure.message;
  }
}
