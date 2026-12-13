// Everything in ./core, and the Playwright matchers. Every export is named, here or in core.ts.
export * from './core.js';

// Matchers: the factory, a ready-made set, and their option and function types.
export { createPerceptualMatchers, perceptualMatchers } from './matchers/create.js';
export type {
  CaptureOptions,
  ComparatorOption,
  MatcherDefaults,
  PerceptualMatchers,
  PerceptualPixelOptions,
  PerceptualScreenshotOptions,
  ToBePerceptuallyNear,
  ToMatchPerceptually,
} from './matchers/types.js';
