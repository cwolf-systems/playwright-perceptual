import { describe, expect, it } from 'vitest';
import type { ImageComparator } from '../../src/compare/types.js';
import type { createPerceptualMatchers } from '../../src/matchers/create.js';
import type {
  MatcherDefaults,
  PerceptualPixelOptions,
  PerceptualScreenshotOptions,
} from '../../src/matchers/types.js';

// What the option types let a TypeScript caller write. Each @ts-expect-error line is a mistake
// the matchers also refuse at run time, for JavaScript callers: the type check fails if the line
// compiles, so these tests are run by `npm run typecheck`. Their bodies only count the cases.

/** A comparator that finds nothing changed. */
const strict: ImageComparator = {
  compare: (expected) => ({
    width: expected.width,
    height: expected.height,
    differing: 0,
    notes: [],
  }),
  diff: (expected) => ({
    width: expected.width,
    height: expected.height,
    differing: 0,
    notes: [],
    diff: expected,
  }),
};

/** An assertion's screenshot options, under a suite made with `defaults`. */
type Under<Defaults extends MatcherDefaults> = NonNullable<
  Parameters<ReturnType<typeof createPerceptualMatchers<Defaults>>['toMatchPerceptually']>[2]
>;

/** An assertion's pixel options, under a suite made with `defaults`. */
type PixelsUnder<Defaults extends MatcherDefaults> = NonNullable<
  Parameters<ReturnType<typeof createPerceptualMatchers<Defaults>>['toBePerceptuallyNear']>[2]
>;

describe('the option types', () => {
  it('take comparison options or a comparator, never both', () => {
    const cases: PerceptualScreenshotOptions[] = [
      { maxDeltaE: 2, ignoreShifts: false },
      { comparator: strict, maxDiffPixels: 3 },
      // @ts-expect-error a comparator replaces the comparator that maxDeltaE configures
      { comparator: strict, maxDeltaE: 2 },
    ];
    const pixels: PerceptualPixelOptions[] = [
      { comparator: strict, within: 0.9 },
      // @ts-expect-error as for screenshots
      { comparator: strict, ignoreRounding: true },
    ];
    const suites: MatcherDefaults[] = [
      { comparator: strict, timeout: 1_000 },
      // @ts-expect-error a suite's comparator with its own comparison options
      { comparator: strict, ignoreAntialiasing: false },
    ];
    expect(cases.length + pixels.length + suites.length).toBe(7);
  });

  it("take only another comparator under a suite's comparator", () => {
    const cases: Under<{ comparator: ImageComparator }>[] = [
      { comparator: strict },
      { maxDiffPixels: 3 },
      // @ts-expect-error nothing under the suite's comparator would use maxDeltaE
      { maxDeltaE: 2 },
    ];
    const pixels: PixelsUnder<{ comparator: ImageComparator }>[] = [
      { within: 0.9 },
      // @ts-expect-error as for screenshots
      { ignoreShifts: false },
    ];
    expect(cases.length + pixels.length).toBe(5);
  });

  it("take an assertion's own comparator under a suite's comparison options", () => {
    const cases: Under<{ maxDeltaE: number }>[] = [{ comparator: strict }, { maxDeltaE: 3 }];
    expect(cases).toHaveLength(2);
  });
});
