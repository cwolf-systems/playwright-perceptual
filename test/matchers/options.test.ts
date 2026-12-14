import { describe, expect, it } from 'vitest';
import { PerceptualComparator } from '../../src/compare/comparator.js';
import { InvalidOptionError } from '../../src/errors.js';
import { resolveMatcherOptions } from '../../src/matchers/options.js';
import type {
  MatcherDefaults,
  PerceptualPixelOptions,
  PerceptualScreenshotOptions,
} from '../../src/matchers/types.js';

type Options = PerceptualScreenshotOptions & PerceptualPixelOptions;

/** Options as JavaScript can pass them, past what the types allow: the run-time check's case. */
const untyped = (options: object): MatcherDefaults => options;

const comparator = new PerceptualComparator();

describe('resolveMatcherOptions', () => {
  it("lays an assertion's options over the suite defaults", () => {
    expect(resolveMatcherOptions({ maxDeltaE: 2, maxDiffPixels: 5 }, { maxDeltaE: 3 })).toEqual({
      maxDeltaE: 3,
      maxDiffPixels: 5,
    });
  });

  it.each<[Options, string]>([
    [{ maxDeltaE: -1 }, 'maxDeltaE'],
    [{ maxDiffPixels: -1 }, 'maxDiffPixels'],
    [{ maxDiffPixelRatio: 1.5 }, 'maxDiffPixelRatio'],
    [{ within: 2 }, 'within'],
    [{ timeout: -1 }, 'timeout'],
    [{ timeout: Number.NaN }, 'timeout'],
  ])('refuses %o', (overrides, option) => {
    expect(() => resolveMatcherOptions({}, overrides)).toThrow(InvalidOptionError);
    expect(() => resolveMatcherOptions({}, overrides)).toThrow(new RegExp(`^${option} must be`));
  });

  it('checks the suite defaults too', () => {
    expect(() => resolveMatcherOptions({ timeout: -5 }, {})).toThrow(InvalidOptionError);
  });

  it('takes a timeout of 0, which means none', () => {
    expect(resolveMatcherOptions({}, { timeout: 0 })).toEqual({ timeout: 0 });
  });

  it('refuses a comparator given with options for the comparator it replaces', () => {
    expect(() => resolveMatcherOptions({}, untyped({ comparator, maxDeltaE: 2 }))).toThrow(
      'maxDeltaE must be left out where a comparator is given, since the comparator replaces the one it configures, got 2',
    );
    expect(() => resolveMatcherOptions(untyped({ comparator, ignoreShifts: false }), {})).toThrow(
      InvalidOptionError,
    );
  });

  it("refuses an assertion's comparison options under a suite's comparator", () => {
    expect(() => resolveMatcherOptions({ comparator }, untyped({ maxDeltaE: 2 }))).toThrow(
      InvalidOptionError,
    );
    expect(() => resolveMatcherOptions({ comparator }, untyped({ ignoreRounding: true }))).toThrow(
      InvalidOptionError,
    );
  });

  it("lets an assertion's comparator replace a suite's comparison options", () => {
    expect(resolveMatcherOptions({ maxDeltaE: 2 }, { comparator })).toEqual({
      maxDeltaE: 2,
      comparator,
    });
    expect(resolveMatcherOptions({ comparator }, { maxDiffPixels: 3 })).toEqual({
      comparator,
      maxDiffPixels: 3,
    });
  });
});
