/**
 * FR3: finishing email verification from the PKCE callback.
 *
 * Auth confirms the address when the emailed link is opened, before it redirects here with a code. The code
 * exchange only signs this browser or device in. It can fail after a successful confirmation: another tab
 * holding an expired session clears every stored PKCE verifier, the flow state expires, or the code was already
 * spent. A failed exchange never proves who is signed in, so an existing session is not reported as this
 * verification's sign-in.
 *
 * - `signed-in`: this exchange signed the verified account in, and it is still signed in.
 * - `confirmed`: Auth recognized the code, so the address is verified, but nobody was signed in from it.
 * - `unconfirmed`: the exchange failed in a way that cannot show whether Auth ever issued the code. The person
 *   should try logging in, and request a new email only if login says the address is unverified.
 */
export type VerificationOutcome = 'signed-in' | 'confirmed' | 'unconfirmed';

interface VerificationAuth {
  exchangeCodeForSession(code: string): Promise<{ data: { user: { id: string } | null } | null; error: { code?: string } | null }>;
  getSession(): Promise<{ data: { session: { user: { id: string } } | null } }>;
}

/** Auth found the flow state for this code, so it issued the code after confirming the address. */
const RECOGNIZED = new Set(['flow_state_expired', 'bad_code_verifier']);
/**
 * Auth never checked the code (the verifier is checked on the device first), or does not know it: it may be
 * spent, or it may never have been issued.
 */
const UNCHECKED = new Set(['pkce_code_verifier_not_found', 'flow_state_not_found']);

/** Exchanges still running, so a second mount of the callback waits for the same attempt. */
const inFlight = new Map<string, Promise<VerificationOutcome>>();
/** Codes this app run exchanged, with the account each one signed in. */
const spent = new Map<string, string>();
const STORAGE_PREFIX = 'tinir:verified:';

function readSpent(code: string): string | undefined {
  const cached = spent.get(code);
  if (cached) return cached;
  if (typeof sessionStorage === 'undefined') return undefined;
  try {
    const stored = sessionStorage.getItem(`${STORAGE_PREFIX}${code}`);
    if (stored) {
      spent.set(code, stored);
      return stored;
    }
  } catch {
    // Storage can be blocked in restricted browser contexts.
  }
  return undefined;
}

function writeSpent(code: string, userId: string) {
  spent.set(code, userId);
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${code}`, userId);
  } catch {
    // In-memory tracking still covers remounts within this run.
  }
}

/** Exchanges a code once, however often the callback screen mounts; a failed attempt can be retried. */
export function exchangeVerificationCode(auth: VerificationAuth, code: string): Promise<VerificationOutcome> {
  const existing = inFlight.get(code);
  if (existing) return existing;
  const attempt = exchange(auth, code).finally(() => inFlight.delete(code));
  inFlight.set(code, attempt);
  return attempt;
}

async function exchange(auth: VerificationAuth, code: string): Promise<VerificationOutcome> {
  const account = readSpent(code);
  if (account) {
    // Reopened or reloaded after a successful exchange: verified, but signed in only while that same account still is.
    const current = await auth.getSession().catch(() => null);
    return current?.data.session?.user.id === account ? 'signed-in' : 'confirmed';
  }
  const { data, error } = await auth.exchangeCodeForSession(code);
  if (!error) {
    const userId = data?.user?.id;
    if (!userId) return 'unconfirmed';
    writeSpent(code, userId);
    return 'signed-in';
  }
  if (error.code && RECOGNIZED.has(error.code)) return 'confirmed';
  if (error.code && UNCHECKED.has(error.code)) return 'unconfirmed';
  throw error;
}
