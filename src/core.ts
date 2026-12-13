// The comparison and the snapshot workflow without the Playwright matchers, for any test runner
// or script. Nothing imported from here loads @playwright/test.
export { deltaE2000, type Weights } from './color/ciede2000.js';
export { compareImages, PerceptualComparator } from './compare/comparator.js';
export {
  ImageSizeError,
  InvalidImageError,
  InvalidOptionError,
  PerceptualError,
  PngDecodeError,
} from './errors.js';
export { isAntialiased } from './image/antialiasing.js';
export { decodePng } from './image/png.js';
export { createShiftDetector, isShifted } from './image/shift.js';
export { matchSnapshot, type MatchRequest, type MatchResult } from './snapshot/match.js';
export type { Artifact, ScreenshotSource, SnapshotStore } from './snapshot/ports.js';
export type * from './color/types.js';
export type * from './compare/types.js';
export type * from './image/types.js';
export type * from './snapshot/types.js';
