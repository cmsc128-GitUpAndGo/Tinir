import { beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({
  readFile: vi.fn(),
  initialize: vi.fn(),
  limits: {} as Record<string, bigint>,
}));
vi.mock('@imagemagick/magick-wasm', () => ({
  initializeImageMagick: mock.initialize,
  ResourceLimits: mock.limits,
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
const expectedLimits = {
  memory: 96n * 1024n * 1024n,
  maxMemoryRequest: 64n * 1024n * 1024n,
  disk: 0n,
  width: 6000n,
  height: 6000n,
  listLength: 8n,
  time: 10n,
};
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  for (const key of Object.keys(mock.limits)) delete mock.limits[key];
  vi.stubGlobal('Deno', { readFile: mock.readFile });
});
it('retries loading the image library after a failed read and configures resource limits', async () => {
  const { optimizeImage } = await import(imagePath);
  mock.readFile.mockRejectedValueOnce(new Error('wasm unavailable')).mockResolvedValue(new Uint8Array([0]));
  await expect(optimizeImage(png, 'image/png')).rejects.toThrow('wasm unavailable');
  expect(mock.limits).toEqual({});
  await expect(optimizeImage(png, 'image/png')).resolves.toEqual(new Uint8Array([1, 2]));
  expect(mock.readFile).toHaveBeenCalledTimes(2);
  expect(mock.initialize).toHaveBeenCalledTimes(1);
  expect(mock.limits).toEqual(expectedLimits);
});
it('retries after initializeImageMagick fails and configures resource limits on recovery', async () => {
  const { optimizeImage } = await import(imagePath);
  mock.readFile.mockResolvedValue(new Uint8Array([0]));
  mock.initialize.mockRejectedValueOnce(new Error('wasm init failed')).mockResolvedValue(undefined);
  await expect(optimizeImage(png, 'image/png')).rejects.toThrow('wasm init failed');
  expect(mock.limits).toEqual({});
  await expect(optimizeImage(png, 'image/png')).resolves.toEqual(new Uint8Array([1, 2]));
  expect(mock.readFile).toHaveBeenCalledTimes(2);
  expect(mock.initialize).toHaveBeenCalledTimes(2);
  expect(mock.limits).toEqual(expectedLimits);
});
it('shares a failing in-flight load across concurrent callers and lets a later call recover', async () => {
  const { optimizeImage } = await import(imagePath);
  let fail!: (error: Error) => void;
  mock.readFile
    .mockImplementationOnce(() => new Promise<Uint8Array>((_resolve, reject) => { fail = reject; }))
    .mockResolvedValueOnce(new Uint8Array([0]));
  const first = optimizeImage(png, 'image/png');
  const second = optimizeImage(png, 'image/png');
  fail(new Error('wasm unavailable'));
  await expect(first).rejects.toThrow('wasm unavailable');
  await expect(second).rejects.toThrow('wasm unavailable');
  expect(mock.readFile).toHaveBeenCalledTimes(1);
  expect(mock.limits).toEqual({});

  await expect(optimizeImage(png, 'image/png')).resolves.toEqual(new Uint8Array([1, 2]));
  expect(mock.readFile).toHaveBeenCalledTimes(2);
  expect(mock.initialize).toHaveBeenCalledTimes(1);
  expect(mock.limits).toEqual(expectedLimits);
});
it('shares a succeeding in-flight load across concurrent callers and initializes once', async () => {
  const { optimizeImage } = await import(imagePath);
  let resolveFile!: (bytes: Uint8Array) => void;
  mock.readFile.mockImplementationOnce(() => new Promise<Uint8Array>((resolve) => { resolveFile = resolve; }));
  const first = optimizeImage(png, 'image/png');
  const second = optimizeImage(png, 'image/png');
  resolveFile(new Uint8Array([0]));
  await expect(Promise.all([first, second])).resolves.toEqual([new Uint8Array([1, 2]), new Uint8Array([1, 2])]);
  expect(mock.readFile).toHaveBeenCalledTimes(1);
  expect(mock.initialize).toHaveBeenCalledTimes(1);
  expect(mock.limits).toEqual(expectedLimits);
});
it('loads the image library once after it succeeds', async () => {
  const { optimizeImage } = await import(imagePath);
  mock.readFile.mockResolvedValue(new Uint8Array([0]));
  await optimizeImage(png, 'image/png');
  await optimizeImage(png, 'image/png');
  expect(mock.readFile).toHaveBeenCalledTimes(1);
  expect(mock.limits).toEqual(expectedLimits);
});
