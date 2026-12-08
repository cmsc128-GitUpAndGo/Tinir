import { describe, expect, it } from 'vitest';
import { verificationStatus } from '../src/services/verification-status';

describe('email verification feedback (FR3, NFR12)', () => {
  it('says the link is invalid when it has no code, even after verification', () => {
    expect(verificationStatus({ state: 'verified' })).toEqual({
      message: 'This verification link is invalid or expired. Request a new email.',
      tone: 'error',
      needsNewEmail: true,
    });
  });

  it('says the link is invalid or expired when the provider sent an error, even after verification', () => {
    expect(verificationStatus({ code: 'abc', error: 'access_denied', state: 'verified' })).toEqual({
      message: 'This verification link is invalid or expired. Request a new email.',
      tone: 'error',
      needsNewEmail: true,
    });
  });

  it('shows progress while the code is being exchanged', () => {
    expect(verificationStatus({ code: 'abc', state: 'pending' })).toEqual({ message: 'Verifying your email…', tone: 'info', needsNewEmail: false });
  });

  it('confirms a verified email without asking for another one', () => {
    expect(verificationStatus({ code: 'abc', state: 'verified' })).toEqual({ message: 'Your email is verified.', tone: 'success', needsNewEmail: false });
  });

  it('tells a verified person who could not be signed in to log in, not to request another email', () => {
    expect(verificationStatus({ code: 'abc', state: 'confirmed' })).toEqual({
      message: 'Your email is verified. Log in to continue.',
      tone: 'success',
      needsNewEmail: false,
    });
  });

  it('asks someone to log in first when the app cannot tell whether the email was verified', () => {
    const status = verificationStatus({ code: 'abc', state: 'unconfirmed' });
    expect(status.tone).toBe('error');
    expect(status.needsNewEmail).toBe(true);
    expect(status.message).toContain('so log in');
    expect(status.message).not.toMatch(/^Your email is verified/);
  });

  it('explains a failed attempt and points to a new email', () => {
    const status = verificationStatus({ code: 'abc', state: 'failed' });
    expect(status.tone).toBe('error');
    expect(status.needsNewEmail).toBe(true);
    expect(status.message).toContain('request a new email');
  });
});
