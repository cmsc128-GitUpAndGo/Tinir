import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ invoke: vi.fn(), openFile: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ getSupabase: () => ({ functions: { invoke: mock.invoke } }) }));
vi.mock('expo-file-system', () => ({
  File: class extends File {
    constructor(uri: string) {
      const name = mock.openFile(uri);
      super([new Uint8Array(128)], name, { type: 'image/jpeg' });
    }
  },
}));

import { BackendError } from '../src/services/errors';
import { media } from '../src/services/media';

describe('media client (FR9, NFR5, NFR12)', () => {
  const originalUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;

  beforeEach(() => {
    mock.invoke.mockReset();
    mock.openFile.mockReset();
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
  });

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    else process.env.EXPO_PUBLIC_SUPABASE_URL = originalUrl;
  });

  it('rejects files over 5 MB before calling the media function', async () => {
    const oversized = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/jpeg' });
    await expect(media.upload('listing-1', oversized)).rejects.toMatchObject({
      error: { code: 'INVALID_INPUT', message: 'Photos must be 5 MB or smaller.' },
    });
    expect(mock.invoke).not.toHaveBeenCalled();
  });

  it('uploads files within 5 MB as multipart FormData', async () => {
    mock.invoke.mockResolvedValue({ data: { id: 'photo-1' }, error: null });
    const file = new Blob([new Uint8Array(128)], { type: 'image/jpeg' });
    await expect(media.upload('listing-1', file)).resolves.toEqual({ id: 'photo-1' });
    expect(mock.invoke).toHaveBeenCalledTimes(1);
    const [fnName, options] = mock.invoke.mock.calls[0];
    expect(fnName).toBe('media');
    expect(options.body).toBeInstanceOf(FormData);
    expect((options.body as FormData).get('listing_id')).toBe('listing-1');
  });

  it('opens a native picker URI as a file before adding it to the multipart body', async () => {
    const uri = 'file:///cache/ImagePicker/room.jpg';
    mock.openFile.mockReturnValue('room.jpg');
    mock.invoke.mockResolvedValue({ data: { id: 'photo-1' }, error: null });

    await media.upload('listing-1', { uri });

    expect(mock.openFile).toHaveBeenCalledWith(uri);
    const [, options] = mock.invoke.mock.calls[0];
    expect((options.body as FormData).get('file')).toMatchObject({
      name: 'room.jpg', type: 'image/jpeg', size: 128,
    });
  });

  it('unwraps structured JSON error responses from the media function', async () => {
    mock.invoke.mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ error: { code: 'INVALID_INPUT', message: 'Invalid multipart request.' } }), { status: 400 }),
      },
    });
    await expect(media.remove('listing-1', 'photo-1')).rejects.toMatchObject({
      error: { code: 'INVALID_INPUT', message: 'Couldn’t send that. Try again.' },
    });
  });

  it('falls back to a safe BackendError when the error response has no structured JSON payload', async () => {
    mock.invoke.mockResolvedValue({
      data: null,
      error: {
        message: 'secret upstream trace',
        context: new Response('Internal error', { status: 500 }),
      },
    });
    const caught = await media.remove('listing-1', 'photo-1').catch((err) => err);
    expect(caught).toBeInstanceOf(BackendError);
    expect(caught.error.code).toBe('REQUEST_FAILED');
    expect(JSON.stringify(caught.error)).not.toContain('secret');
  });

  it('resolves relative signed photo URLs against EXPO_PUBLIC_SUPABASE_URL', async () => {
    mock.invoke.mockResolvedValue({
      data: { url: '/storage/v1/object/sign/listing-photos/p1.webp?token=abc', expires_in: 300 },
      error: null,
    });
    await expect(media.url('photo-1')).resolves.toEqual({
      url: 'http://127.0.0.1:54321/storage/v1/object/sign/listing-photos/p1.webp?token=abc',
      expires_in: 300,
    });
  });

  it('keeps already-absolute signed photo URLs unchanged', async () => {
    mock.invoke.mockResolvedValue({
      data: { url: 'https://cdn.example.test/listing-photos/p1.webp?token=abc', expires_in: 300 },
      error: null,
    });
    await expect(media.url('photo-1')).resolves.toEqual({
      url: 'https://cdn.example.test/listing-photos/p1.webp?token=abc',
      expires_in: 300,
    });
  });
});
