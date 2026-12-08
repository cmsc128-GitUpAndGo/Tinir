/**
 * `confirmed`: the email is verified but the person still has to log in on this browser or device.
 * `unconfirmed`: sign-in from the link failed and the app cannot tell whether the address was verified.
 */
export type VerificationState = 'pending' | 'verified' | 'confirmed' | 'unconfirmed' | 'failed';

export interface VerificationStatus {
  message: string;
  tone: 'info' | 'error' | 'success';
  /** The link cannot work, so the person has to ask for a new email (NFR12). */
  needsNewEmail: boolean;
}

/**
 * FR3 / NFR12: what the email verification landing tells the person. A missing code or a provider error in
 * the link means it is invalid or expired; otherwise the message follows how the verification attempt went.
 */
export function verificationStatus({ code, error, state }: { code?: string; error?: string; state: VerificationState }): VerificationStatus {
  if (!code || error) return { message: 'This verification link is invalid or expired. Request a new email.', tone: 'error', needsNewEmail: true };
  if (state === 'verified') return { message: 'Your email is verified.', tone: 'success', needsNewEmail: false };
  // The link confirmed the address, but this browser or device could not be signed in from it.
  if (state === 'confirmed') return { message: 'Your email is verified. Log in to continue.', tone: 'success', needsNewEmail: false };
  // Log in first: login says whether the address is still unverified and offers a new email then.
  if (state === 'unconfirmed') {
    return {
      message: 'We couldn’t sign you in from this link. If it was the latest link we sent, your email is verified, so log in. If log in says your email isn’t verified, request a new link.',
      tone: 'error',
      needsNewEmail: true,
    };
  }
  if (state === 'failed') {
    return { message: 'Verification failed. Open the latest link on the device where you registered, or request a new email.', tone: 'error', needsNewEmail: true };
  }
  return { message: 'Verifying your email…', tone: 'info', needsNewEmail: false };
}
