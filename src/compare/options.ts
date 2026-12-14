import { InvalidOptionError } from '../errors.js';
import type { CompareOptions } from './types.js';

/** @internal */
export const DEFAULT_MAX_DELTA_E = 1;
/** @internal */
export const DEFAULT_IGNORE_ANTIALIASING = true;
/** @internal */
export const DEFAULT_IGNORE_SHIFTS = true;

/** @internal */
export interface ResolvedCompareOptions {
  readonly maxDeltaE: number;
  readonly ignoreAntialiasing: boolean;
  readonly ignoreShifts: boolean;
  readonly ignoreRounding: boolean;
}

/**
 * Throws `InvalidOptionError` if an option is out of range.
 * @internal
 */
export function validateCompareOptions(options: CompareOptions): void {
  const { maxDeltaE } = options;
  if (maxDeltaE !== undefined && !(maxDeltaE >= 0)) {
    throw new InvalidOptionError('maxDeltaE', maxDeltaE, 'a number ≥ 0');
  }
}

/**
 * Fills in the comparison options' defaults. `shiftDetector` says whether a shift detector is in
 * use at all: a comparator built with the shift detector set to `null` has none.
 * @internal
 */
export function resolveCompareOptions(
  options: CompareOptions = {},
  { shiftDetector = true } = {},
): ResolvedCompareOptions {
  validateCompareOptions(options);
  const maxDeltaE = options.maxDeltaE ?? DEFAULT_MAX_DELTA_E;
  const ignoreShifts = options.ignoreShifts ?? DEFAULT_IGNORE_SHIFTS;
  return {
    maxDeltaE,
    ignoreAntialiasing: options.ignoreAntialiasing ?? DEFAULT_IGNORE_ANTIALIASING,
    ignoreShifts,
    // Rounding is set aside by default only while shift tolerance is on, so turning shift
    // tolerance off counts every pixel past the threshold.
    ignoreRounding: options.ignoreRounding ?? (ignoreShifts && shiftDetector),
  };
}
