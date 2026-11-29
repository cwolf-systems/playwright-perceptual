import type { ColorDifference } from '../color/types.js';
import type { NoiseDetector, RgbaImage } from '../image/types.js';

export interface CompareOptions {
  /** Largest ΔE00 a pixel can have and still count as unchanged. */
  readonly maxDeltaE?: number;
  /** Skip pixels that look like anti-aliasing. */
  readonly ignoreAntialiasing?: boolean;
  /** Skip pixels that differ only because content moved by less than a pixel. */
  readonly ignoreShifts?: boolean;
  /**
   * Skip pixels within one level of each other in every channel: rounding, not a change. Such a
   * pixel can reach ΔE00 2.45 in near-black greys. Defaults to on while shift tolerance is on,
   * which in 0.1.0 skipped these pixels as shifts, and off when it is off.
   */
  readonly ignoreRounding?: boolean;
}

/** What any comparator reports. */
export interface Comparison {
  readonly width: number;
  readonly height: number;
  /** Pixels that count as changed. */
  readonly differing: number;
  /**
   * Whether counting stopped once `differing` passed the limit asked of `compare`: more pixels may
   * have changed. Absent or false when every pixel was compared.
   */
  readonly exceeded?: boolean;
  /** Lines for a failure message, after the count of changed pixels. */
  readonly notes: readonly string[];
}

/** A comparison with an image of where the pixels differ. */
export interface DiffedComparison extends Comparison {
  readonly diff: RgbaImage;
}

/** Compares two images of the same size. */
export interface ImageComparator {
  /**
   * With `limit`, the comparator may stop counting once more than `limit` pixels have changed, as
   * a verdict against that many allowed needs no more, and report the comparison as `exceeded`.
   */
  compare(expected: RgbaImage, actual: RgbaImage, limit?: number): Comparison;
  /** Like `compare`, and also paints where the images differ. */
  diff(expected: RgbaImage, actual: RgbaImage): DiffedComparison;
}

/** ΔE00 over all pixels, identical ones counting as 0. */
export interface DeltaEStats {
  readonly mean: number;
  readonly median: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
}

/** A pixel, counted from 0 at the top left, and its colour difference. */
export interface Peak {
  readonly x: number;
  readonly y: number;
  readonly deltaE: number;
}

/** A rectangle of pixels: its top-left pixel, counted from 0 at the top left, and its size. */
export interface PixelBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What the perceptual comparator reports. */
export interface PerceptualComparison extends Comparison {
  /** Pixels past `maxDeltaE`, excluding rounding, anti-aliasing and shifts. */
  readonly differing: number;
  /**
   * Pixels past `maxDeltaE` skipped as rounding: no channel differs by more than one level. Always
   * set by this package's comparator; optional so that comparisons built by hand before 0.2.0, such
   * as test doubles of a custom comparator, still type-check.
   */
  readonly rounded?: number;
  /** Pixels past `maxDeltaE` skipped as anti-aliasing. */
  readonly antialiased: number;
  /** Pixels past `maxDeltaE` skipped as sub-pixel shifts. */
  readonly shifted: number;
  readonly deltaE: DeltaEStats;
  /**
   * The counted pixel with the largest ΔE00, the first in reading order on a tie; null when none
   * counted. When counting stopped at a limit, over the pixels read before it stopped. Always set
   * by this package's comparator; optional so that comparisons built by hand still type-check.
   */
  readonly peak?: Peak | null;
  /** The smallest box holding every counted pixel, null when none counted; as `peak`, otherwise. */
  readonly bounds?: PixelBox | null;
}

/** The replaceable parts of the perceptual comparator. `null` turns a detector off. */
export interface ComparatorParts {
  readonly colorDifference?: ColorDifference;
  /** Asked both ways round: expected against actual, then actual against expected. */
  readonly antialiasing?: NoiseDetector | null;
  /** Asked once, expected against actual. */
  readonly shift?: NoiseDetector | null;
}
