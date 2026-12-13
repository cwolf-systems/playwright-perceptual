import { describe, expect, it } from 'vitest';
import { createPerceptualMatchers, perceptualMatchers } from '../../src/matchers/create.js';
import { solid } from '../helpers.js';
import { matcherState } from './state.js';

describe('createPerceptualMatchers', () => {
  it('gives both matchers, with the suite defaults applied to each', () => {
    const matchers = createPerceptualMatchers({ maxDeltaE: 200 });
    expect(Object.keys(matchers).sort()).toEqual(['toBePerceptuallyNear', 'toMatchPerceptually']);
    const near = matchers.toBePerceptuallyNear.call(
      matcherState(),
      solid(2, 2, [200, 40, 40, 255]),
      solid(2, 2, [128, 128, 128, 255]),
    );
    expect(near.pass).toBe(true);
  });

  it('has a ready-made set with no defaults', () => {
    const near = perceptualMatchers.toBePerceptuallyNear.call(
      matcherState(),
      solid(2, 2, [200, 40, 40, 255]),
      solid(2, 2, [128, 128, 128, 255]),
    );
    expect(near.pass).toBe(false);
  });
});
