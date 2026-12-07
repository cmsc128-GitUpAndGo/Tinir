import { beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ readFile: vi.fn(), initialize: vi.fn() }));
vi.mock('@imagemagick/magick-wasm', () => ({
  initializeImageMagick: mock.initialize,
  ResourceLimits: {},
  MagickFormat: { Png: 'PNG', Jpeg: 'JPEG', WebP: 'WEBP' },
  MagickImageInfo: { create: () => ({ width: 10, height: 10 }) },
  ImageMagick: { read: (_bytes: Uint8Array, _format: string, use: (image: object) => unknown) => use({
    width: 10, height: 10, autoOrient: () => undefined, resize: () => undefined, strip: () => undefined,
    write: (_format: string, done: (output: Uint8Array) => unknown) => done(new Uint8Array([1, 2])),
  }) },
}));
// A variable path keeps the Deno source out of the app's typecheck, like tests/media-handler.test.ts.
const imagePath = '../supabase/functions/media/image.ts';
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]);
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubGlobal('Deno', { readFile: mock.readFile });
});
it('retries loading the image library after a failed load', async () => {
  const { optimizeImage } = await import(imagePath);
  mock.readFile.mockRejectedValueOnce(new Error('wasm unavailable')).mockResolvedValue(new Uint8Array([0]));
  await expect(optimizeImage(png, 'image/png')).rejects.toThrow('wasm unavailable');
  await expect(optimizeImage(png, 'image/png')).resolves.toEqual(new Uint8Array([1, 2]));
  expect(mock.readFile).toHaveBeenCalledTimes(2);
  expect(mock.initialize).toHaveBeenCalledTimes(1);
});
it('loads the image library once after it succeeds', async () => {
  const { optimizeImage } = await import(imagePath);
  mock.readFile.mockResolvedValue(new Uint8Array([0]));
  await optimizeImage(png, 'image/png');
  await optimizeImage(png, 'image/png');
  expect(mock.readFile).toHaveBeenCalledTimes(1);
});
