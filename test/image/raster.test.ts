import { describe, expect, it } from 'vitest';
import { compareImages, PerceptualComparator } from '../../src/compare/comparator.js';
import { InvalidImageError } from '../../src/errors.js';
import { Raster } from '../../src/image/raster.js';
import type { RgbaImage } from '../../src/image/types.js';

/** `length` bytes, starting `offset` bytes into their buffer: unaligned for words unless 0 or 4. */
function bytes(length: number, offset = 0): Uint8Array {
  return new Uint8Array(new ArrayBuffer(length + offset), offset, length);
}

/** `pixels` RGBA pixels of one opaque grey `level`, starting `offset` bytes into their buffer. */
function grey(pixels: number, level: number, offset = 0): Uint8Array {
  const data = bytes(pixels * 4, offset);
  for (let i = 0; i < pixels; i++) data.set([level, level, level, 255], i * 4);
  return data;
}

const image = (width: number, height: number, data: Uint8Array): RgbaImage => ({
  data,
  width,
  height,
});

describe('Raster', () => {
  it('reads an image whose data is exactly its size, aligned or not', () => {
    expect(new Raster(image(2, 2, grey(4, 200)), 'image').words).not.toBeNull();
    const unaligned = new Raster(image(2, 2, grey(4, 200, 1)), 'image');
    expect(unaligned.words).toBeNull();
    expect(unaligned.rgbAt(1, 1)).toBe(0xc8c8c8);
  });

  it('refuses an aligned buffer too short for its size', () => {
    expect(() => new Raster(image(4, 4, bytes(8)), 'actual')).toThrow(InvalidImageError);
  });

  it('refuses an unaligned buffer too short for its size', () => {
    expect(() => new Raster(image(4, 4, bytes(8, 1)), 'actual')).toThrow(InvalidImageError);
  });

  it('refuses a buffer longer than its size', () => {
    expect(() => new Raster(image(2, 2, bytes(20)), 'actual')).toThrow(InvalidImageError);
  });

  it.each([
    [2.5, 2],
    [2, -2],
    [Number.NaN, 2],
    [Number.POSITIVE_INFINITY, 2],
  ])('refuses a size of %d by %d', (width, height) => {
    expect(() => new Raster(image(width, height, bytes(16)), 'actual')).toThrow(InvalidImageError);
  });

  it('names the image and what is wrong with it', () => {
    expect(() => new Raster(image(4, 4, bytes(8)), 'expected')).toThrow(
      'The expected image is invalid: 4×4 RGBA pixels take 64 bytes, but its data holds 8',
    );
    expect(() => new Raster(image(2.5, 2, bytes(16)), 'actual')).toThrow(
      'The actual image is invalid: its size, 2.5×2, is not in whole pixels ≥ 0',
    );
  });
});

describe('compareImages with an invalid image', () => {
  it('throws InvalidImageError for an aligned buffer too short for its size', () => {
    expect(() => compareImages(image(4, 4, grey(16, 0)), image(4, 4, bytes(8)))).toThrow(
      InvalidImageError,
    );
  });

  it('throws InvalidImageError for an unaligned buffer too short, rather than counting a few pixels', () => {
    // Two real pixels each, black against white, claiming 4×4: read past their end, the other 14
    // would read as identical.
    const black = image(4, 4, grey(2, 0, 1));
    const white = image(4, 4, grey(2, 255, 1));
    expect(() => compareImages(black, white)).toThrow(InvalidImageError);
  });

  it('checks each image before comparing their sizes', () => {
    expect(() => compareImages(image(4, 4, grey(16, 0)), image(2, 2, bytes(8)))).toThrow(
      InvalidImageError,
    );
  });

  it.each([-2, Number.POSITIVE_INFINITY])(
    'checks both images before painting a diff image %d pixels wide',
    (width) => {
      const valid = image(2, 2, grey(4, 0));
      const invalid = image(width, 2, bytes(16));
      const comparator = new PerceptualComparator();
      expect(() => comparator.diff(invalid, valid)).toThrow(InvalidImageError);
      expect(() => comparator.diff(valid, invalid)).toThrow(InvalidImageError);
    },
  );
});
