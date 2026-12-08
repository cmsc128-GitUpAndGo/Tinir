import { expect, it } from 'vitest';
import { backendError, plainMessage } from '../src/services/errors';
it('preserves deliberate application errors and hides raw database/provider diagnostics', () => {
  expect(backendError({ message: '{"code":"EMAIL_UNVERIFIED","message":"Verify your email."}' }).error.code).toBe('EMAIL_UNVERIFIED');
  const raw = backendError({ message: 'secret database query and contact details', code: 'XX000' });
  expect(JSON.stringify(raw.error)).not.toContain('secret');
  expect(backendError({ code: '23514' }).error.code).toBe('INVALID_INPUT');
  expect(backendError({ code: '23505' }).error.code).toBe('CONFLICT');
});
it('rewrites generic server field validation errors to plain language', () => {
  expect(plainMessage('Invalid value for price_visible.')).toBe('Something you entered needs another look. Check the form and try again.');
  expect(backendError({ message: '{"code":"INVALID_INPUT","message":"Invalid value for price_visible."}' }).error)
    .toEqual({ code: 'INVALID_INPUT', message: 'Something you entered needs another look. Check the form and try again.' });
  expect(plainMessage('Choose a valid property type.')).toBe('Choose a valid property type.');
});
