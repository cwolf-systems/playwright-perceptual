import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PngDecodeError } from '../../src/errors.js';
import { decodePng, encodePng } from '../../src/image/png.js';
import { setPixel, solid } from '../helpers.js';

describe('png', () => {
  it('round-trips pixels', () => {
    const image = solid(3, 2, [10, 20, 30, 255]);
    const back = decodePng(encodePng(image));
    expect([back.width, back.height]).toEqual([3, 2]);
    expect(Array.from(back.data)).toEqual(Array.from(image.data));
  });

  it('names the source of bytes it cannot read', () => {
    expect(() => decodePng(Buffer.from('not a png'), 'baseline.png')).toThrow(PngDecodeError);
    expect(() => decodePng(Buffer.from('not a png'), 'baseline.png')).toThrow(/baseline\.png/);
  });

  it('encodes every row with the Paeth filter', () => {
    const image = solid(5, 4, [10, 20, 30, 255]);
    setPixel(image, 2, 1, [200, 40, 40, 255]);
    const png = encodePng(image);
    // Chunks after the 8-byte signature: length, type, data, CRC. The image data may span several.
    const data: Buffer[] = [];
    for (let at = 8; at < png.length;) {
      const length = png.readUInt32BE(at);
      if (png.toString('latin1', at + 4, at + 8) === 'IDAT') {
        data.push(png.subarray(at + 8, at + 8 + length));
      }
      at += 12 + length;
    }
    // Each row is its filter type, then 4 bytes a pixel.
    const rows = inflateSync(Buffer.concat(data));
    const stride = 1 + 5 * 4;
    expect(rows.length).toBe(4 * stride);
    const filters = Array.from({ length: 4 }, (_, row) => rows[row * stride]);
    expect(filters).toEqual([4, 4, 4, 4]);
  });
});
