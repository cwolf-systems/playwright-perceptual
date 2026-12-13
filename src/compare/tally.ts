import type { Peak, PixelBox } from './types.js';

/**
 * What a comparison counts past the threshold, and where its counted pixels are: the largest
 * difference and the box around them. Kept as numbers, so counting allocates nothing.
 */
export class Tally {
  /** Pixels past the threshold set aside as rounding. */
  rounded = 0;
  /** Pixels past the threshold set aside as anti-aliasing. */
  antialiased = 0;
  /** Pixels past the threshold set aside as sub-pixel shifts. */
  shifted = 0;
  /** Pixels that count as changed. */
  differing = 0;
  private peakX = -1;
  private peakY = -1;
  private peakDelta = -1;
  private left = Number.POSITIVE_INFINITY;
  private right = -1;
  private top = -1;
  private bottom = -1;

  /** Counts a changed pixel at (x, y) with colour difference `delta`. Pixels come row by row. */
  change(x: number, y: number, delta: number): void {
    this.differing++;
    if (delta > this.peakDelta) {
      this.peakDelta = delta;
      this.peakX = x;
      this.peakY = y;
    }
    // Pixels are read row by row, so the first counted row is the top and the latest the bottom.
    if (this.top < 0) this.top = y;
    this.bottom = y;
    if (x < this.left) this.left = x;
    if (x > this.right) this.right = x;
  }

  /** The counted pixel with the largest difference, the first on a tie; null when none counted. */
  peak(): Peak | null {
    return this.peakX < 0 ? null : { x: this.peakX, y: this.peakY, deltaE: this.peakDelta };
  }

  /** The smallest box holding every counted pixel; null when none counted. */
  bounds(): PixelBox | null {
    if (this.peakX < 0) return null;
    return {
      x: this.left,
      y: this.top,
      width: this.right - this.left + 1,
      height: this.bottom - this.top + 1,
    };
  }
}
