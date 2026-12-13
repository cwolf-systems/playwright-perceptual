import { describe, expect, it } from 'vitest';
import { PerceptualComparator } from '../../src/compare/comparator.js';
import { InvalidImageError, InvalidOptionError } from '../../src/errors.js';
import { createToBePerceptuallyNear } from '../../src/matchers/to-be-perceptually-near.js';
import { setPixel, solid } from '../helpers.js';
import { matcherState } from './state.js';

const GREY = [128, 128, 128, 255] as const;
const RED = [200, 40, 40, 255] as const;

/** A 10×1 grey image with its first `changed` pixels red. */
function strip(changed: number) {
  const image = solid(10, 1, GREY);
  for (let x = 0; x < changed; x++) setPixel(image, x, 0, RED);
  return image;
}

/** The default comparator, recording the limit of each `compare`. */
class RecordingComparator extends PerceptualComparator {
  readonly limits: (number | undefined)[] = [];

  override compare(...[expected, actual, limit]: Parameters<PerceptualComparator['compare']>) {
    this.limits.push(limit);
    return super.compare(expected, actual, limit);
  }
}

describe('toBePerceptuallyNear', () => {
  const toBePerceptuallyNear = createToBePerceptuallyNear({});

  it('passes identical pixels and fails any change by default', () => {
    expect(toBePerceptuallyNear.call(matcherState(), strip(0), strip(0)).pass).toBe(true);
    const result = toBePerceptuallyNear.call(matcherState(), strip(1), strip(0));
    expect(result).toMatchObject({ pass: false, name: 'toBePerceptuallyNear' });
    expect(result.message()).toMatch(
      /^toBePerceptuallyNear\n\nExpected 100% of pixels unchanged\.\n1 pixels \(10\.00% of the image\) changed\.\n/,
    );
  });

  it('allows the share of pixels `within` leaves, in whole pixels', () => {
    expect(
      toBePerceptuallyNear.call(matcherState(), strip(1), strip(0), { within: 0.9 }).pass,
    ).toBe(true);
    const result = toBePerceptuallyNear.call(matcherState(), strip(2), strip(0), { within: 0.9 });
    expect(result.pass).toBe(false);
    expect(result.message()).toMatch(/Expected 90% of pixels unchanged\./);
  });

  it('gives `within` to four decimal places in its message', () => {
    const result = toBePerceptuallyNear.call(matcherState(), strip(10), strip(0), {
      within: 0.12345,
    });
    expect(result.message()).toMatch(/Expected 12\.345% of pixels unchanged\./);
  });

  it('takes the suite defaults, which an assertion overrides', () => {
    const loose = createToBePerceptuallyNear({ within: 0.5 });
    expect(loose.call(matcherState(), strip(5), strip(0)).pass).toBe(true);
    expect(loose.call(matcherState(), strip(5), strip(0), { within: 1 }).pass).toBe(false);
    const tolerant = createToBePerceptuallyNear({ maxDeltaE: 200 });
    expect(tolerant.call(matcherState(), strip(5), strip(0)).pass).toBe(true);
  });

  it.each([-0.1, 1.1, Number.NaN])('refuses within %d', (within) => {
    expect(() => toBePerceptuallyNear.call(matcherState(), strip(0), strip(0), { within })).toThrow(
      InvalidOptionError,
    );
  });

  it('fails images of different sizes with their sizes', () => {
    const result = toBePerceptuallyNear.call(matcherState(), solid(4, 4, GREY), solid(2, 2, GREY));
    expect(result.pass).toBe(false);
    expect(result.message()).toBe('toBePerceptuallyNear\n\nExpected an image 2×2, got 4×4.');
  });

  it('compares in full without .not, and stops at the allowance with it', () => {
    const comparator = new RecordingComparator();
    toBePerceptuallyNear.call(matcherState(), strip(8), strip(0), { comparator, within: 0.9 });
    expect(comparator.limits).toEqual([undefined]);

    const negated = new RecordingComparator();
    const result = toBePerceptuallyNear.call(matcherState(true), strip(8), strip(0), {
      comparator: negated,
      within: 0.9,
    });
    expect(result.pass).toBe(false);
    expect(negated.limits).toEqual([1]);
    // The message, if asked for, counts in full.
    expect(result.message()).toMatch(
      /^toBePerceptuallyNear not\n\nExpected the pixels to differ visibly\.\n8 pixels \(80\.00% of the image\) changed\./,
    );
    expect(negated.limits).toEqual([1, undefined]);
  });

  it('with .not, reports a match from the verdict without comparing again', () => {
    const comparator = new RecordingComparator();
    const result = toBePerceptuallyNear.call(matcherState(true), strip(0), strip(0), {
      comparator,
    });
    expect(result.pass).toBe(true);
    expect(result.message()).toMatch(/\n0 pixels \(0\.00% of the image\) changed\./);
    expect(comparator.limits).toEqual([0]);
  });

  it('uses a comparator it is given in place of the perceptual one', () => {
    const lenient = {
      compare: () => ({ width: 10, height: 1, differing: 0, notes: [] }),
      diff: () => {
        throw new Error('not called');
      },
    };
    expect(
      toBePerceptuallyNear.call(matcherState(), strip(10), strip(0), { comparator: lenient }).pass,
    ).toBe(true);
  });
});

describe('toBePerceptuallyNear with an invalid image', () => {
  const toBePerceptuallyNear = createToBePerceptuallyNear({});

  it('throws InvalidImageError rather than reporting a change of size', () => {
    const short = { data: new Uint8Array(8), width: 4, height: 4 };
    expect(() =>
      toBePerceptuallyNear.call(matcherState(), short, solid(2, 1, [0, 0, 0, 255])),
    ).toThrow(InvalidImageError);
    expect(() =>
      toBePerceptuallyNear.call(matcherState(), solid(2, 1, [0, 0, 0, 255]), short),
    ).toThrow(InvalidImageError);
  });
});
