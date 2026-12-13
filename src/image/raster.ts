import { overWhite, pack } from '../color/rgb.js';
import { InvalidImageError } from '../errors.js';
import type { Pixels, RgbaImage } from './types.js';

const CHANNELS = 4;
const OPAQUE = 255;

export const onEdge = (pixels: Pixels, x: number, y: number): boolean =>
  x === 0 || y === 0 || x === pixels.width - 1 || y === pixels.height - 1;

/**
 * Throws `InvalidImageError` unless `image` is whole pixels in size and its data holds exactly
 * that many RGBA pixels. Pixels past the end of short data would otherwise read as black in both
 * images, and so as unchanged. `role` names the image in the error.
 */
export function assertRgbaImage(image: RgbaImage, role: string): void {
  const { width, height, data } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0) {
    throw new InvalidImageError(role, `its size, ${width}×${height}, is not in whole pixels ≥ 0`);
  }
  const needed = width * height * CHANNELS;
  if (data.length !== needed) {
    throw new InvalidImageError(
      role,
      `${width}×${height} RGBA pixels take ${needed} bytes, but its data holds ${data.length}`,
    );
  }
}

/** Pixels of an RGBA image, with a word view for comparing whole pixels at once. */
export class Raster implements Pixels {
  readonly width: number;
  readonly height: number;
  readonly pixels: number;
  /**
   * The pixels as 32-bit words, so two pixels can be tested for equality in one comparison.
   * Null when the bytes aren't aligned for a word view.
   */
  readonly words: Uint32Array | null;

  /** Throws `InvalidImageError`, naming the image by `role`, if its data doesn't fit its size. */
  constructor(
    private readonly image: RgbaImage,
    role = 'image',
  ) {
    assertRgbaImage(image, role);
    this.width = image.width;
    this.height = image.height;
    this.pixels = image.width * image.height;
    const { buffer, byteOffset } = image.data;
    this.words =
      byteOffset % CHANNELS === 0 ? new Uint32Array(buffer, byteOffset, this.pixels) : null;
  }

  /** The colour at a pixel index as 0xRRGGBB. */
  rgb(index: number): number {
    const d = this.image.data;
    const i = index * CHANNELS;
    const alpha = d[i + 3]!;
    if (alpha === OPAQUE) return pack(d[i]!, d[i + 1]!, d[i + 2]!);
    return pack(overWhite(d[i]!, alpha), overWhite(d[i + 1]!, alpha), overWhite(d[i + 2]!, alpha));
  }

  rgbAt(x: number, y: number): number {
    return this.rgb(y * this.width + x);
  }
}
