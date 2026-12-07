/**
 * FR3: finishing email verification from the PKCE callback.
 *
 * Auth confirms the address when the emailed link is opened, before it redirects here with a code. The code
 * exchange only signs this browser or device in. It can fail after a successful confirmation: another tab
 * holding an expired session clears every stored PKCE verifier, the flow state expires, or a second mount of
 * the callback reuses a spent code. In those cases the person is verified but signed out, and must be told to
 * log in rather than to request another email (which Auth would not send for a confirmed address).
 */
export type VerificationOutcome = 'signed-in' | 'confirmed';

interface VerificationAuth {
  exchangeCodeForSession(code: string): Promise<{ error: { code?: string } | null }>;
  getSession(): Promise<{ data: { session: unknown } }>;
}

/** Auth errors that mean only the sign-in step failed; the link itself was accepted. */
const SIGN_IN_ONLY = new Set(['pkce_code_verifier_not_found', 'flow_state_not_found', 'flow_state_expired', 'bad_code_verifier']);

const pending = new Map<string, Promise<VerificationOutcome>>();

/** Exchanges a code once per page load, however often the callback screen mounts. */
export function exchangeVerificationCode(auth: VerificationAuth, code: string): Promise<VerificationOutcome> {
  const existing = pending.get(code);
  if (existing) return existing;
  const attempt = exchange(auth, code);
  pending.set(code, attempt);
  // A network failure can be retried with the same code; a settled outcome stays cached.
  attempt.catch(() => pending.delete(code));
  return attempt;
}

async function exchange(auth: VerificationAuth, code: string): Promise<VerificationOutcome> {
  const { error } = await auth.exchangeCodeForSession(code);
  if (!error) return 'signed-in';
  if ((await auth.getSession().catch(() => null))?.data.session) return 'signed-in';
  if (error.code && SIGN_IN_ONLY.has(error.code)) return 'confirmed';
  throw error;
}
