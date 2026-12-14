// What the main entry point imports from matchers/, all of it public and named again in
// ../index.ts. Nothing below the entry points imports this module.

export { createPerceptualMatchers, perceptualMatchers } from './create.js';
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
} from './types.js';
