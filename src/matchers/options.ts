import { PerceptualComparator } from '../compare/comparator.js';
import { validateCompareOptions } from '../compare/options.js';
import type { CompareOptions, ImageComparator } from '../compare/types.js';
import { InvalidOptionError } from '../errors.js';
import { validateTolerance } from '../snapshot/tolerance.js';
import type {
  ComparatorOption,
  MatcherDefaults,
  PerceptualPixelOptions,
  PerceptualScreenshotOptions,
} from './types.js';

/** `toBePerceptuallyNear`'s default: every pixel unchanged. */
export const DEFAULT_WITHIN = 1;

/** `toHaveScreenshot`'s capture defaults. */
export const CAPTURE_DEFAULTS = { animations: 'disabled', caret: 'hide', scale: 'css' } as const;

/** The options that configure the perceptual comparator, which a `comparator` replaces. */
const PERCEPTUAL_OPTIONS = [
  'maxDeltaE',
  'ignoreAntialiasing',
  'ignoreShifts',
  'ignoreRounding',
] as const satisfies readonly (keyof CompareOptions)[];

/**
 * Throws if a set of options gives options for the perceptual comparator while `comparator`, the
 * comparator that applies to that set, replaces it: they would be silently ignored.
 */
function refuseReplacedOptions(
  options: CompareOptions,
  comparator: ImageComparator | undefined,
): void {
  if (comparator === undefined) return;
  for (const option of PERCEPTUAL_OPTIONS) {
    if (options[option] !== undefined) {
      throw new InvalidOptionError(
        option,
        options[option],
        'left out where a comparator is given, since the comparator replaces the one it configures',
      );
    }
  }
}

/**
 * An assertion's options over the suite defaults, each checked once, at the start of the
 * assertion: a value out of range throws `InvalidOptionError` before anything is captured.
 */
export function resolveMatcherOptions<
  Overrides extends PerceptualScreenshotOptions | PerceptualPixelOptions,
>(defaults: MatcherDefaults, overrides: Overrides): MatcherDefaults & Overrides {
  // A suite's comparator applies to its own options and to an assertion's, unless the assertion
  // brings its own; an assertion's comparator replaces the suite's options, which is allowed, as
  // a suite can't unset its defaults for one assertion.
  refuseReplacedOptions(defaults, defaults.comparator);
  refuseReplacedOptions(overrides, overrides.comparator ?? defaults.comparator);
  const options = { ...defaults, ...overrides };
  validateCompareOptions(options);
  validateTolerance(options);
  const { within, timeout } = options;
  if (within !== undefined && !(within >= 0 && within <= 1)) {
    throw new InvalidOptionError('within', within, 'between 0 and 1');
  }
  if (timeout !== undefined && !(timeout >= 0)) {
    throw new InvalidOptionError('timeout', timeout, 'a number of milliseconds ≥ 0');
  }
  return options;
}

/** The comparator an assertion asked for, or the perceptual one its compare options configure. */
export const comparatorFor = (options: CompareOptions & ComparatorOption): ImageComparator =>
  options.comparator ?? new PerceptualComparator(options);
