import { describe, expect, it, vi } from 'vitest';
import { exchangeVerificationCode } from '../src/services/verification';

let next = 0;
const code = () => `code-${++next}`;
function auth(error: { code?: string } | null, session: unknown = null) {
  return {
    exchangeCodeForSession: vi.fn(async () => ({ error })),
    getSession: vi.fn(async () => ({ data: { session } })),
  };
}

describe('finishing email verification (FR3)', () => {
  it('signs the person in when the code exchange succeeds', async () => {
    await expect(exchangeVerificationCode(auth(null), code())).resolves.toBe('signed-in');
  });

  for (const reason of ['pkce_code_verifier_not_found', 'flow_state_not_found', 'flow_state_expired', 'bad_code_verifier']) {
    it(`reports a verified but signed-out person when the exchange fails with ${reason}`, async () => {
      await expect(exchangeVerificationCode(auth({ code: reason }), code())).resolves.toBe('confirmed');
    });
  }

  it('keeps a session that is already in place when the exchange fails', async () => {
    await expect(exchangeVerificationCode(auth({ code: 'flow_state_not_found' }, { access_token: 't' }), code())).resolves.toBe('signed-in');
  });

  it('exchanges a code only once when the callback mounts twice', async () => {
    const client = auth(null);
    const c = code();
    const [first, second] = await Promise.all([exchangeVerificationCode(client, c), exchangeVerificationCode(client, c)]);
    expect([first, second]).toEqual(['signed-in', 'signed-in']);
    expect(client.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('fails on other errors and allows another attempt with the same code', async () => {
    const client = auth({ code: 'unexpected_failure' });
    const c = code();
    await expect(exchangeVerificationCode(client, c)).rejects.toMatchObject({ code: 'unexpected_failure' });
    client.exchangeCodeForSession.mockResolvedValueOnce({ error: null });
    await expect(exchangeVerificationCode(client, c)).resolves.toBe('signed-in');
  });
});
