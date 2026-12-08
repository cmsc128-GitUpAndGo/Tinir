import { describe, expect, it, vi } from 'vitest';
import { exchangeVerificationCode } from '../src/services/verification';

let next = 0;
const code = () => `code-${++next}`;
type Session = { user: { id: string } } | null;
function auth(error: { code?: string } | null, session: Session = null) {
  const client = {
    session,
    exchangeCodeForSession: vi.fn(async () => (error ? { data: { user: null }, error } : { data: { user: { id: 'verified-user' } }, error: null })),
    getSession: vi.fn(async () => ({ data: { session: client.session } })),
  };
  return client;
}

describe('finishing email verification (FR3)', () => {
  it('signs the person in when the code exchange succeeds', async () => {
    await expect(exchangeVerificationCode(auth(null), code())).resolves.toBe('signed-in');
  });

  for (const reason of ['flow_state_expired', 'bad_code_verifier']) {
    it(`reports a verified but signed-out person when Auth recognizes the code but fails with ${reason}`, async () => {
      await expect(exchangeVerificationCode(auth({ code: reason }), code())).resolves.toBe('confirmed');
    });
  }

  for (const reason of ['pkce_code_verifier_not_found', 'flow_state_not_found']) {
    it(`does not claim the email is verified when the code was never checked or is unknown (${reason})`, async () => {
      await expect(exchangeVerificationCode(auth({ code: reason }), code())).resolves.toBe('unconfirmed');
    });
  }

  it('does not report another account’s session as this verification’s sign-in', async () => {
    const client = auth({ code: 'flow_state_expired' }, { user: { id: 'someone-else' } });
    await expect(exchangeVerificationCode(client, code())).resolves.toBe('confirmed');
    const unchecked = auth({ code: 'pkce_code_verifier_not_found' }, { user: { id: 'someone-else' } });
    await expect(exchangeVerificationCode(unchecked, code())).resolves.toBe('unconfirmed');
  });

  it('exchanges a code only once when the callback mounts twice', async () => {
    const client = auth(null);
    const c = code();
    const [first, second] = await Promise.all([exchangeVerificationCode(client, c), exchangeVerificationCode(client, c)]);
    expect([first, second]).toEqual(['signed-in', 'signed-in']);
    expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('reopening a used link reports signed in only while that account is still signed in', async () => {
    const client = auth(null);
    const c = code();
    await expect(exchangeVerificationCode(client, c)).resolves.toBe('signed-in');
    client.session = { user: { id: 'verified-user' } };
    await expect(exchangeVerificationCode(client, c)).resolves.toBe('signed-in');
    client.session = null;
    await expect(exchangeVerificationCode(client, c)).resolves.toBe('confirmed');
    client.session = { user: { id: 'someone-else' } };
    await expect(exchangeVerificationCode(client, c)).resolves.toBe('confirmed');
    expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('fails on other errors and allows another attempt with the same code', async () => {
    const client = auth({ code: 'unexpected_failure' });
    const c = code();
    await expect(exchangeVerificationCode(client, c)).rejects.toMatchObject({ code: 'unexpected_failure' });
    client.exchangeCodeForSession.mockResolvedValueOnce({ data: { user: { id: 'verified-user' } }, error: null });
    await expect(exchangeVerificationCode(client, c)).resolves.toBe('signed-in');
  });
});
