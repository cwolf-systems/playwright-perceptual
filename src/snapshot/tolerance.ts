import { InvalidOptionError } from '../errors.js';
import type { ImageComparator } from '../compare/index.js';
import type { Judge } from './capture.js';
import type { Tolerance } from './types.js';

const DEFAULT_MAX_DIFF_PIXELS = 0;

// A share of an image can land just off a whole number of pixels in floating point:
// (1 - 0.9) × 10 is 0.9999999999999998. Counts are rounded to this precision before flooring.
const COUNT_PRECISION = 1e6;

/**
 * The whole pixels in a fractional count, robust to floating-point error.
 * @internal
 */
export const wholePixels = (count: number): number =>
  Math.floor(Math.round(count * COUNT_PRECISION) / COUNT_PRECISION);

/**
 * Throws `InvalidOptionError` if either limit is out of range.
 * @internal
 */
export function validateTolerance(tolerance: Tolerance): void {
  const { maxDiffPixels, maxDiffPixelRatio } = tolerance;
  if (maxDiffPixels !== undefined && !(maxDiffPixels >= 0)) {
    throw new InvalidOptionError('maxDiffPixels', maxDiffPixels, 'a number ≥ 0');
  }
  if (maxDiffPixelRatio !== undefined && !(maxDiffPixelRatio >= 0 && maxDiffPixelRatio <= 1)) {
    throw new InvalidOptionError('maxDiffPixelRatio', maxDiffPixelRatio, 'between 0 and 1');
  }
}

/**
 * Changed pixels allowed in an image of `pixels` pixels: the stricter of the two limits.
 * @internal
 */
export function allowedDiffPixels(tolerance: Tolerance, pixels: number): number {
  validateTolerance(tolerance);
  return allowance(tolerance, pixels);
}

/** `allowedDiffPixels` for a tolerance already validated. */
function allowance(tolerance: Tolerance, pixels: number): number {
  const { maxDiffPixels, maxDiffPixelRatio } = tolerance;
  const limits = [
    maxDiffPixels,
    maxDiffPixelRatio === undefined ? undefined : wholePixels(maxDiffPixelRatio * pixels),
  ].filter((limit) => limit !== undefined);
  return limits.length === 0 ? DEFAULT_MAX_DIFF_PIXELS : Math.min(...limits);
}

/**
 * Judges a pair against the tolerance. Only the verdict is asked for, so counting may stop once
 * past the allowance; a failure's message comes from the full comparison its diff image is painted
 * from.
 * @internal
 */
export function judgeWith(comparator: ImageComparator, tolerance: Tolerance): Judge {
  // Once, rather than for every pair judged.
  validateTolerance(tolerance);
  return (expected, actual) => {
    if (expected.width !== actual.width || expected.height !== actual.height) {
      return { kind: 'resized' };
    }
    const allowed = allowance(tolerance, expected.width * expected.height);
    const comparison = comparator.compare(expected, actual, allowed);
    return { kind: 'compared', comparison, agrees: comparison.differing <= allowed };
  };
}
