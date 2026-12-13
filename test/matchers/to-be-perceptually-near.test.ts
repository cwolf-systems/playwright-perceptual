import type { ExpectMatcherState } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { InvalidImageError } from '../../src/errors.js';
import { createToBePerceptuallyNear } from '../../src/matchers/to-be-perceptually-near.js';
import { solid } from '../helpers.js';

/** The part of Playwright's matcher state the matcher reads. */
const state = {
  isNot: false,
  utils: { matcherHint: () => 'hint' },
} as unknown as ExpectMatcherState;

describe('toBePerceptuallyNear with an invalid image', () => {
  const toBePerceptuallyNear = createToBePerceptuallyNear({});

  it('throws InvalidImageError rather than reporting a change of size', () => {
    const short = { data: new Uint8Array(8), width: 4, height: 4 };
    expect(() => toBePerceptuallyNear.call(state, short, solid(2, 1, [0, 0, 0, 255]))).toThrow(
      InvalidImageError,
    );
    expect(() => toBePerceptuallyNear.call(state, solid(2, 1, [0, 0, 0, 255]), short)).toThrow(
      InvalidImageError,
    );
  });
});
