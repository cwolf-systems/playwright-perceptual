import { luma } from '../color/index.js';
import type { RgbaImage } from '../image/index.js';

const CHANNELS = 4;
const OPAQUE = 255;
const WHITE = 255;

type Colour = readonly [red: number, green: number, blue: number];

const CHANGED: Colour = [255, 0, 0];
const ANTIALIASED: Colour = [255, 255, 0];
const SHIFTED: Colour = [0, 160, 255];
// Pale blue: rounding is noise by definition and can cover most of a grainy image, so it stays
// quiet, and kept off green, which red-green colour blindness confuses with the red of changes.
const ROUNDED: Colour = [150, 200, 240];

/** Unchanged pixels keep this much of their contrast against white, so changes stand out. */
const FADE = 0.1;

/**
 * Paints a diff image: changes red, anti-aliasing yellow, shifts blue, rounding pale blue,
 * everything else faded grey.
 * @internal
 */
export class DiffImage {
  readonly image: RgbaImage;

  constructor(width: number, height: number) {
    this.image = { data: new Uint8Array(width * height * CHANNELS), width, height };
  }

  unchanged(index: number, rgb: number): void {
    const v = Math.round(WHITE + (luma(rgb) - WHITE) * FADE);
    this.paint(index, v, v, v);
  }

  changed(index: number): void {
    this.paintColour(index, CHANGED);
  }

  antialiased(index: number): void {
    this.paintColour(index, ANTIALIASED);
  }

  shifted(index: number): void {
    this.paintColour(index, SHIFTED);
  }

  rounded(index: number): void {
    this.paintColour(index, ROUNDED);
  }

  private paintColour(index: number, colour: Colour): void {
    this.paint(index, colour[0], colour[1], colour[2]);
  }

  // Byte by byte: it runs once per pixel, and an array per call would be allocated and copied.
  private paint(index: number, r: number, g: number, b: number): void {
    const data = this.image.data;
    const i = index * CHANNELS;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = OPAQUE;
  }
}
