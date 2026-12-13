// The comparison and the snapshot workflow without the Playwright matchers, for any test runner
// or script. Nothing imported from here loads @playwright/test. Every export is named here: a
// type added to a module is public only once it is added to this list or to index.ts.

// Colour: CIEDE2000 and the colour types it works on.
export { deltaE2000, type Weights } from './color/ciede2000.js';
export type { ColorDifference, Lab } from './color/types.js';

// Images: pixel access, PNG decoding and the noise detectors.
export { isAntialiased } from './image/antialiasing.js';
export { decodePng } from './image/png.js';
export { createShiftDetector, isShifted } from './image/shift.js';
export type { NoiseDetector, Pixels, RgbaImage } from './image/types.js';

// Comparison: the perceptual comparator, its options and what it reports.
export { compareImages, PerceptualComparator } from './compare/comparator.js';
export type {
  ChangeLocation,
  ComparatorParts,
  CompareOptions,
  Comparison,
  DeltaEStats,
  DiffedComparison,
  ImageComparator,
  Peak,
  PerceptualComparison,
  PixelBox,
  PixelCount,
} from './compare/types.js';

// The snapshot workflow and the ports it runs against.
export { matchSnapshot, type MatchRequest, type MatchResult } from './snapshot/match.js';
export type { Artifact, ScreenshotSource, SnapshotStore } from './snapshot/ports.js';
export type { Tolerance, UpdateMode } from './snapshot/types.js';

// Errors: misuse throws one of these; a failed comparison never does.
export {
  ImageSizeError,
  InvalidImageError,
  InvalidOptionError,
  PerceptualError,
  PngDecodeError,
  type ImageRole,
} from './errors.js';
