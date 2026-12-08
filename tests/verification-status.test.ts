import { describe, expect, it } from 'vitest';
import { verificationState, verificationStatus, type VerificationState } from '../src/services/verification-status';

describe('email verification feedback (FR3, NFR12)', () => {
  it('says the link is invalid when it has no code, regardless of state', () => {
    for (const state of ['pending', 'verified', 'confirmed', 'unconfirmed', 'failed'] as VerificationState[]) {
      expect(verificationStatus({ state }), state).toEqual({
        kind: 'invalid',
        message: 'This verification link is invalid or expired. Request a new email.',
        tone: 'error',
        needsNewEmail: true,
      });
    }
  });

  it('says the link is invalid or expired when the provider sent an error, regardless of state', () => {
    for (const state of ['pending', 'verified', 'confirmed', 'unconfirmed', 'failed'] as VerificationState[]) {
      expect(verificationStatus({ code: 'abc', error: 'access_denied', state }), state).toEqual({
        kind: 'invalid',
        message: 'This verification link is invalid or expired. Request a new email.',
        tone: 'error',
        needsNewEmail: true,
      });
    }
  });

  it('shows progress while the code is being exchanged', () => {
    expect(verificationStatus({ code: 'abc', state: 'pending' })).toEqual({
      kind: 'pending',
      message: 'Verifying your email…',
      tone: 'info',
      needsNewEmail: false,
    });
  });

  it('shows sign-in success only while the active session matches the exchanged identity', () => {
    const outcome = { kind: 'exchanged', userId: 'verified-user' } as const;
    expect(verificationState(outcome, { loading: true })).toBe('pending');
    expect(verificationState(outcome, { loading: false, userId: outcome.userId })).toBe('verified');
    expect(verificationState(outcome, { loading: false })).toBe('confirmed');
    expect(verificationState(outcome, { loading: false, userId: 'another-user' })).toBe('confirmed');
    expect(verificationState({ kind: 'unconfirmed' }, { loading: false, userId: outcome.userId })).toBe('unconfirmed');
  });

  it('confirms a verified email without asking for another one', () => {
    expect(verificationStatus({ code: 'abc', state: 'verified' })).toEqual({
      kind: 'verified',
      message: 'Your email is verified.',
      tone: 'success',
      needsNewEmail: false,
    });
  });

  it('tells a verified person who could not be signed in to log in, not to request another email', () => {
    expect(verificationStatus({ code: 'abc', state: 'confirmed' })).toEqual({
      kind: 'confirmed',
      message: 'Your email is verified. Log in to continue.',
      tone: 'success',
      needsNewEmail: false,
    });
  });

  it('asks someone to log in first when the app cannot tell whether the email was verified', () => {
    const status = verificationStatus({ code: 'abc', state: 'unconfirmed' });
    expect(status.kind).toBe('unconfirmed');
    expect(status.tone).toBe('error');
    expect(status.needsNewEmail).toBe(false);
    expect(status.message).toContain('Try logging in');
    expect(status.message).not.toMatch(/^Your email is verified/);
  });

  it('advises trying log in first on a failed attempt before requesting a new email', () => {
    const status = verificationStatus({ code: 'abc', state: 'failed' });
    expect(status.kind).toBe('failed');
    expect(status.tone).toBe('error');
    expect(status.needsNewEmail).toBe(true);
    expect(status.message).toContain('Try logging in first');
    expect(status.message).toContain('request a new email');
  });
});
