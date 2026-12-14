// Everything in ./core, and the Playwright matchers. Every export is named, here or in core.ts.
export * from './core.js';

// Matchers: the factory, a ready-made set, and their option and function types.
export { createPerceptualMatchers, perceptualMatchers } from './matchers/index.js';
export type {
  CaptureOptions,
  ChoiceUnder,
  ComparatorChoice,
  ComparatorOverride,
  MatcherDefaults,
  PerceptualMatchers,
  PerceptualPixelOptions,
  PerceptualScreenshotOptions,
  PixelSettings,
  ScreenshotSettings,
  ToBePerceptuallyNear,
  ToMatchPerceptually,
} from './matchers/index.js';
