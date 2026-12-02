import { describe, expect, it } from 'vitest';

import { supabaseServiceUrl } from '@/lib/supabase/service-url';

describe('Supabase service URL', () => {
  it('accepts HTTPS in production and development', () => {
    for (const development of [true, false]) {
      expect(supabaseServiceUrl('https://example.test', development).origin).toBe('https://example.test');
    }
  });

  it('accepts HTTP only in development, including a device-reachable host', () => {
    const address = 'http://10.0.2.2:54621';
    expect(supabaseServiceUrl(address, true).origin).toBe(address);
    expect(() => supabaseServiceUrl(address, false)).toThrow('require HTTPS');
  });

  it.each(['example.test', 'ftp://example.test', 'https://u:p@example.test', 'https://example.test/?x=y', 'https://example.test/#fragment'])(
    'rejects unsafe or malformed service URL %s',
    (address) => expect(() => supabaseServiceUrl(address, true)).toThrow(),
  );
});
