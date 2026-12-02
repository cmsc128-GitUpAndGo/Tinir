import { describe, expect, it } from 'vitest';
import { verificationStatus } from '../src/services/verification-status';

describe('email verification feedback (FR3, NFR12)', () => {
  it('says the link is invalid when it has no code', () => {
    expect(verificationStatus({ state: 'pending' })).toEqual({
      message: 'This verification link is invalid or expired. Request a new email.',
      needsNewEmail: true,
    });
  });

  it('says the link is invalid or expired when the provider sent an error, even with a code', () => {
    expect(verificationStatus({ code: 'abc', error: 'access_denied', state: 'verified' })).toMatchObject({ needsNewEmail: true });
  });

  it('shows progress while the code is being exchanged', () => {
    expect(verificationStatus({ code: 'abc', state: 'pending' })).toEqual({ message: 'Verifying your email…', needsNewEmail: false });
  });

  it('confirms a verified email without asking for another one', () => {
    expect(verificationStatus({ code: 'abc', state: 'verified' })).toEqual({ message: 'Your email is verified.', needsNewEmail: false });
  });

  it('explains a failed attempt and points to a new email', () => {
    const status = verificationStatus({ code: 'abc', state: 'failed' });
    expect(status.needsNewEmail).toBe(true);
    expect(status.message).toContain('request a new email');
  });
});
