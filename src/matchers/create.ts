import type { ChoiceUnder, MatcherDefaults, PerceptualMatchers } from './types.js';
import { createToBePerceptuallyNear } from './to-be-perceptually-near.js';
import { createToMatchPerceptually } from './to-match-perceptually.js';

/**
 * Matchers for `expect.extend`, with defaults applied to every assertion. Options given to an
 * assertion override them. Under a suite that brings its own `comparator`, an assertion's options
 * may name another comparator, but no comparison options, which neither would use.
 *
 * ```ts
 * const expect = base.extend(createPerceptualMatchers({ maxDeltaE: 2 }));
 * ```
 */
export function createPerceptualMatchers<
  // No defaults leave every choice to the assertion.
  const Defaults extends MatcherDefaults = { readonly comparator?: never },
>(defaults?: Defaults): PerceptualMatchers<ChoiceUnder<Defaults>> {
  const given: MatcherDefaults = defaults ?? {};
  return {
    toMatchPerceptually: createToMatchPerceptually(given),
    toBePerceptuallyNear: createToBePerceptuallyNear(given),
  };
}

export const perceptualMatchers = createPerceptualMatchers();
