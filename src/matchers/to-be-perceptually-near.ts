import type { ExpectMatcherState, MatcherReturnType } from '@playwright/test';
import { DEFAULT_WITHIN } from '../defaults.js';
import { InvalidOptionError } from '../errors.js';
import { assertRgbaImage } from '../image/raster.js';
import { describeComparison, describeSize } from '../snapshot/report.js';
import { allowedDiffPixels } from '../snapshot/tolerance.js';
import type { RgbaImage } from '../image/types.js';
import type { MatcherDefaults, PerceptualPixelOptions, ToBePerceptuallyNear } from './types.js';
import { comparatorFor } from './shared.js';

const NAME = 'toBePerceptuallyNear';

const percent = (share: number): string => `${Number((share * 100).toFixed(4))}%`;

export function createToBePerceptuallyNear(defaults: MatcherDefaults): ToBePerceptuallyNear {
  return function toBePerceptuallyNear(
    this: ExpectMatcherState,
    actual: RgbaImage,
    expected: RgbaImage,
    overrides: PerceptualPixelOptions = {},
  ): MatcherReturnType {
    const options = { ...defaults, ...overrides };
    const within = options.within ?? DEFAULT_WITHIN;
    if (!(within >= 0 && within <= 1)) {
      throw new InvalidOptionError('within', within, 'between 0 and 1');
    }
    // Before the sizes are compared: an invalid image's size says nothing about its pixels.
    assertRgbaImage(actual, 'actual');
    assertRgbaImage(expected, 'expected');

    const hint = this.utils.matcherHint(NAME, undefined, undefined, { isNot: this.isNot });
    if (expected.width !== actual.width || expected.height !== actual.height) {
      return {
        pass: false,
        name: NAME,
        message: () => `${hint}\n\n${describeSize(expected, actual)}`,
      };
    }

    // With .not, more pixels changed than allowed is the expected outcome: the assertion passes
    // and no message is asked for, so counting can stop there. Without it, that outcome is a
    // failure whose message gives the full count, so the comparison runs in full once.
    // The share `within` leaves is the allowance, counted as the screenshot matcher counts it.
    const comparator = comparatorFor(options);
    const allowed = allowedDiffPixels(
      { maxDiffPixelRatio: 1 - within },
      actual.width * actual.height,
    );
    const verdict = comparator.compare(expected, actual, this.isNot ? allowed : undefined);
    const pass = verdict.differing <= allowed;
    let complete = verdict.exceeded ? null : verdict;
    const full = () => (complete ??= comparator.compare(expected, actual));
    const expectation = this.isNot
      ? 'Expected the pixels to differ visibly.'
      : `Expected ${percent(within)} of pixels unchanged.`;
    return {
      pass,
      name: NAME,
      message: () => `${hint}\n\n${expectation}\n${describeComparison(full())}`,
    };
  };
}
