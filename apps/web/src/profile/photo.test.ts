import { afterEach, expect, it, vi } from 'vitest';
import { pictureIn } from './photo';

const file = new Blob(['a picture']);
const picture = { width: 600, height: 300 } as ImageBitmap;
const browserThat = (reads: (options?: ImageBitmapOptions) => boolean) =>
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn((_: Blob, options?: ImageBitmapOptions) =>
      reads(options) ? Promise.resolve(picture) : Promise.reject(new TypeError('refused')),
    ),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

it('reads a photo turned as the camera says, in a browser that knows how', async () => {
  browserThat(() => true);
  expect(await pictureIn(file)).toBe(picture);
  expect(createImageBitmap).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
});

it('reads it the browser’s own way where the turn is not known, rather than refuse it', async () => {
  browserThat((options) => options === undefined);
  expect(await pictureIn(file)).toBe(picture);
  expect(createImageBitmap).toHaveBeenCalledTimes(2);
});

it('finds no picture in a file that no browser can read', async () => {
  browserThat(() => false);
  expect(await pictureIn(file)).toBeUndefined();
});
