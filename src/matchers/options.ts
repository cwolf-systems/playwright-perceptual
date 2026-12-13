import { PerceptualComparator } from '../compare/comparator.js';
import type { CompareOptions, ImageComparator } from '../compare/types.js';
import type { ComparatorOption } from './types.js';

/** `toBePerceptuallyNear`'s default: every pixel unchanged. */
export const DEFAULT_WITHIN = 1;

/** `toHaveScreenshot`'s capture defaults. */
export const CAPTURE_DEFAULTS = { animations: 'disabled', caret: 'hide', scale: 'css' } as const;

/** The comparator an assertion asked for, or the perceptual one its compare options configure. */
export const comparatorFor = (options: CompareOptions & ComparatorOption): ImageComparator =>
  options.comparator ?? new PerceptualComparator(options);
