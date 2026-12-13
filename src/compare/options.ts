import { InvalidOptionError } from '../errors.js';
import type { CompareOptions } from './types.js';

export const DEFAULT_MAX_DELTA_E = 1;
export const DEFAULT_IGNORE_ANTIALIASING = true;
export const DEFAULT_IGNORE_SHIFTS = true;

export interface ResolvedCompareOptions {
  readonly maxDeltaE: number;
  readonly ignoreAntialiasing: boolean;
  readonly ignoreShifts: boolean;
  readonly ignoreRounding: boolean;
}

/**
 * Fills in the comparison options' defaults. `shiftDetector` says whether a shift detector is in
 * use at all: a comparator built with the shift detector set to `null` has none.
 */
export function resolveCompareOptions(
  options: CompareOptions = {},
  { shiftDetector = true } = {},
): ResolvedCompareOptions {
  const maxDeltaE = options.maxDeltaE ?? DEFAULT_MAX_DELTA_E;
  if (!(maxDeltaE >= 0)) throw new InvalidOptionError('maxDeltaE', maxDeltaE, 'a number ≥ 0');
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
