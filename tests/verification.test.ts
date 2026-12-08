import { afterEach, describe, expect, it, vi } from 'vitest';

const supabaseMock = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@/lib/supabase/client', () => ({
  getSupabase: () => ({ auth: { exchangeCodeForSession: supabaseMock.exchangeCodeForSession } }),
}));

import { completeVerification } from '../src/services/auth';
import { exchangeVerificationCode } from '../src/services/verification';

let next = 0;
const code = () => `code-${++next}`;
type ExchangeResult = { data: { user: { id: string } | null } | null; error: { code?: string } | null };
const exchanged = { kind: 'exchanged', userId: 'verified-user' };
function auth(error: { code?: string } | null) {
  return {
    exchangeCodeForSession: vi.fn(async (): Promise<ExchangeResult> => (
      error ? { data: { user: null }, error } : { data: { user: { id: exchanged.userId } }, error: null }
    )),
  };
}

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
    clear: () => values.clear(),
    key: (index) => [...values.keys()][index] ?? null,
    get length() { return values.size; },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('finishing email verification (FR3)', () => {
  it('signs the person in when the code exchange succeeds', async () => {
    await expect(exchangeVerificationCode(auth(null), code())).resolves.toEqual(exchanged);
  });

  it('treats a successful exchange with no user id as unconfirmed without recording it as spent', async () => {
    const client = auth(null);
    client.exchangeCodeForSession.mockResolvedValueOnce({ data: { user: null }, error: null });
    const c = code();
    await expect(exchangeVerificationCode(client, c)).resolves.toEqual({ kind: 'unconfirmed' });
    // Not recorded as spent, so a later valid exchange can still succeed.
    await expect(exchangeVerificationCode(client, c)).resolves.toEqual(exchanged);
    expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(2);
  });

  for (const reason of ['flow_state_expired', 'bad_code_verifier']) {
    it(`reports a verified but signed-out person when Auth recognizes the code but fails with ${reason}`, async () => {
      await expect(exchangeVerificationCode(auth({ code: reason }), code())).resolves.toEqual({ kind: 'confirmed' });
    });
  }

  for (const reason of ['pkce_code_verifier_not_found', 'flow_state_not_found']) {
    it(`does not claim the email is verified when the code was never checked or is unknown (${reason})`, async () => {
      await expect(exchangeVerificationCode(auth({ code: reason }), code())).resolves.toEqual({ kind: 'unconfirmed' });
    });
  }

  it('exchanges a code only once when the callback mounts twice', async () => {
    const client = auth(null);
    const c = code();
    const [first, second] = await Promise.all([exchangeVerificationCode(client, c), exchangeVerificationCode(client, c)]);
    expect([first, second]).toEqual([exchanged, exchanged]);
    expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('shares a concurrent failing attempt and allows a retry afterwards', async () => {
    let fail!: (error: { code: string }) => void;
    const client = auth(null);
    client.exchangeCodeForSession.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    const c = code();
    const first = exchangeVerificationCode(client, c);
    const second = exchangeVerificationCode(client, c);
    fail({ code: 'unexpected_failure' });
    await expect(first).rejects.toMatchObject({ code: 'unexpected_failure' });
    await expect(second).rejects.toMatchObject({ code: 'unexpected_failure' });
    expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(1);

    await expect(exchangeVerificationCode(client, c)).resolves.toEqual(exchanged);
    expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(2);
  });

  it('preserves the identity from the exchange when reopening a used link', async () => {
    const client = auth(null);
    const c = code();
    await expect(exchangeVerificationCode(client, c)).resolves.toEqual(exchanged);
    await expect(exchangeVerificationCode(client, c)).resolves.toEqual(exchanged);
    expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('remembers a spent code across web reloads via sessionStorage', async () => {
    vi.stubGlobal('sessionStorage', memoryStorage());
    const c = code();
    await expect(exchangeVerificationCode(auth(null), c)).resolves.toEqual(exchanged);

    vi.resetModules();
    const { exchangeVerificationCode: reloadedExchange } = await import('../src/services/verification');
    const client = auth({ code: 'flow_state_not_found' });
    await expect(reloadedExchange(client, c)).resolves.toEqual(exchanged);
    expect(client.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('still exchanges the code when the browser denies access to sessionStorage', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      get() { throw new DOMException('Storage denied', 'SecurityError'); },
    });

    try {
      const client = auth(null);
      const c = code();
      await expect(exchangeVerificationCode(client, c)).resolves.toEqual(exchanged);
      await expect(exchangeVerificationCode(client, c)).resolves.toEqual(exchanged);
      expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    } finally {
      if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
      else Reflect.deleteProperty(globalThis, 'sessionStorage');
    }
  });

  it('fails on other errors and allows another attempt with the same code', async () => {
    const client = auth({ code: 'unexpected_failure' });
    const c = code();
    await expect(exchangeVerificationCode(client, c)).rejects.toMatchObject({ code: 'unexpected_failure' });
    client.exchangeCodeForSession.mockResolvedValueOnce({ data: { user: { id: 'verified-user' } }, error: null });
    await expect(exchangeVerificationCode(client, c)).resolves.toEqual(exchanged);
  });

  it('rejects callback URLs with missing codes, query errors, or hash errors before calling Auth', async () => {
    for (const badUrl of [
      'http://127.0.0.1:8081/auth/callback',
      'http://127.0.0.1:8081/auth/callback?code=abc&error=access_denied',
      'http://127.0.0.1:8081/auth/callback#error=access_denied&error_code=otp_expired',
      'http://127.0.0.1:8081/auth/callback?code=abc#error=access_denied&error_code=otp_expired',
    ]) {
      await expect(completeVerification(badUrl), badUrl).rejects.toMatchObject({ error: { code: 'INVALID_INPUT' } });
    }
    expect(supabaseMock.exchangeCodeForSession).not.toHaveBeenCalled();

    const c = code();
    supabaseMock.exchangeCodeForSession.mockResolvedValueOnce({ data: { user: { id: 'verified-user' } }, error: null });
    await expect(completeVerification(`http://127.0.0.1:8081/auth/callback?code=${c}`)).resolves.toEqual(exchanged);
    expect(supabaseMock.exchangeCodeForSession).toHaveBeenCalledWith(c);
  });
});
