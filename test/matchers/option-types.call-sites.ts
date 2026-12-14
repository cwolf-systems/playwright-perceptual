import type { expect as playwrightExpect, Page } from '@playwright/test';
import type { ImageComparator } from '../../src/compare/types.js';
import type { createPerceptualMatchers, perceptualMatchers } from '../../src/matchers/create.js';
import type { MatcherDefaults } from '../../src/matchers/types.js';
import type { RgbaImage } from '../../src/image/types.js';

// The option rules at the call site, as a suite writes them: defaults inferred from a value, and
// the matchers through Playwright's expect.extend. Types only: nothing here runs, so nothing
// loads Playwright; `npm run typecheck` compiles it, and each @ts-expect-error line fails the
// check if its mistake compiles.

declare const base: typeof playwrightExpect;
declare const create: typeof createPerceptualMatchers;
declare const ready: typeof perceptualMatchers;
declare const page: Page;
declare const image: RgbaImage;
declare const strict: ImageComparator;
declare const defaults: MatcherDefaults;

export async function callSites(): Promise<void> {
  const plain = base.extend(create());
  // @ts-expect-error a comparator replaces the comparator that maxDeltaE configures
  await plain(page).toMatchPerceptually('a', { comparator: strict, maxDeltaE: 2 });

  const preset = base.extend(ready);
  // @ts-expect-error as through createPerceptualMatchers()
  await preset(page).toMatchPerceptually('a', { comparator: strict, maxDeltaE: 2 });

  const tuned = base.extend(create({ maxDeltaE: 2 }));
  await tuned(page).toMatchPerceptually('a', { comparator: strict });

  const custom = base.extend(create({ comparator: strict }));
  await custom(page).toMatchPerceptually('a', { comparator: strict });
  // @ts-expect-error nothing under the suite's comparator would use maxDeltaE
  await custom(page).toMatchPerceptually('a', { maxDeltaE: 2 });
  // @ts-expect-error the same with .not
  await custom(page).not.toMatchPerceptually('a', { maxDeltaE: 2 });
  // @ts-expect-error the same for pixels
  custom(image).toBePerceptuallyNear(image, { ignoreShifts: false });

  // @ts-expect-error a suite's comparator with its own comparison options
  create({ comparator: strict, ignoreRounding: true });

  const fromVariable = base.extend(create(defaults));
  // @ts-expect-error a suite built from a MatcherDefaults value still refuses both at once
  await fromVariable(page).toMatchPerceptually('a', { comparator: strict, maxDeltaE: 2 });
}
