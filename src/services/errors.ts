import type { BackendErrorShape } from './contracts';
export class BackendError extends Error implements BackendErrorShape {
  error: BackendErrorShape['error'];
  constructor(code: string, message: string, fields?: Record<string, string>) {
    super(message); this.name = 'BackendError'; this.error = { code, message, ...(fields ? { fields } : {}) };
  }
}
const safeCodes = new Set(['INVALID_INPUT', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'EMAIL_UNVERIFIED', 'RATE_LIMITED']);

const CHECK_FORM = 'Something you entered needs another look. Check the form and try again.';

/**
 * The server's generic input messages name database fields ("Invalid value for price_visible."), which mean
 * nothing to the people using the app, so they are replaced with plain wording. Specific messages, such as
 * "Choose a valid property type.", are kept.
 */
export function plainMessage(message: string): string {
  if (/^Invalid value for /.test(message)) return CHECK_FORM;
  if (message === 'Invalid pagination.' || message === 'Invalid search filters.') return 'Couldn’t load the list with those filters. Clear them and try again.';
  if (/^Invalid (multipart|JSON) request\.$/.test(message)) return 'Couldn’t send that. Try again.';
  return message;
}
export function backendError(error: unknown): BackendError {
  if (error instanceof BackendError) return error;
  const e = error as { code?: string; message?: string };
  try {
    const value = JSON.parse(e?.message ?? '') as { code: string; message: string };
    if (safeCodes.has(value.code) && typeof value.message === 'string') return new BackendError(value.code, plainMessage(value.message));
  } catch { /* Raw SQL/provider diagnostics are deliberately not user-facing. */ }
  if (e?.code === '23505') return new BackendError('CONFLICT', 'That’s already been done, or something else is still waiting. Refresh and try again.');
  if (['23514', '23502', '23503', '22P02', '22003', '22023', '22001'].includes(e?.code ?? '')) return new BackendError('INVALID_INPUT', CHECK_FORM);
  if (e?.code === '42501' || e?.code === 'PGRST301') return new BackendError('FORBIDDEN', 'Your account can’t do that.');
  if (e?.code === 'email_not_confirmed') return new BackendError('EMAIL_UNVERIFIED', 'Verify your email before logging in.');
  if (e?.code === 'invalid_credentials') return new BackendError('INVALID_CREDENTIALS', 'Email or password is incorrect.');
  if (e?.code?.startsWith('over_')) return new BackendError('RATE_LIMITED', 'Too many tries. Wait a moment, then try again.');
  return new BackendError('REQUEST_FAILED', 'Something went wrong. Check your internet connection and try again.');
}
