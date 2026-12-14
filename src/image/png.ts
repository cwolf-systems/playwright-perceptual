import { PNG } from 'pngjs';
import { PngDecodeError } from '../errors.js';
import type { RgbaImage } from './types.js';

/** Decodes PNG bytes. `source` names them in the error if they can't be read. */
export function decodePng(bytes: Buffer, source = 'image'): RgbaImage {
  try {
    const png = PNG.sync.read(bytes);
    return { data: png.data, width: png.width, height: png.height };
  } catch (cause) {
    throw new PngDecodeError(source, { cause });
  }
}

// pngjs tries all five row filters on every row by default and keeps the smallest. One filter,
// Paeth, encodes a diff image in about a third of the time for a few per cent more bytes.
const PAETH = 4;

/** @internal */
export function encodePng(image: RgbaImage): Buffer {
  const png = new PNG({ width: image.width, height: image.height });
  png.data = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength);
  return PNG.sync.write(png, { filterType: PAETH });
}
