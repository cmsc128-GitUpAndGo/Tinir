export type VerificationState = 'pending' | 'verified' | 'failed';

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
  if (state === 'failed') {
    return { message: 'Verification failed. Open the latest link on the device where you registered, or request a new email.', tone: 'error', needsNewEmail: true };
  }
  return { message: 'Verifying your email…', tone: 'info', needsNewEmail: false };
}
