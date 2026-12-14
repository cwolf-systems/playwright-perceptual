// The comparison and the snapshot workflow without the Playwright matchers, for any test runner
// or script. Nothing imported from here loads @playwright/test. Every export is named here: a
// name in a module's index.ts is public only once it is added to this list or to index.ts, and
// its internal tag removed.

// Colour: CIEDE2000 and the colour types it works on.
export { deltaE2000, type ColorDifference, type Lab, type Weights } from './color/index.js';

// Images: pixel access, PNG decoding and the noise detectors.
export {
  createShiftDetector,
  decodePng,
  isAntialiased,
  type NoiseDetector,
  type Pixels,
  type RgbaImage,
} from './image/index.js';

// Comparison: the perceptual comparator, its options and what it reports.
export { compareImages, PerceptualComparator } from './compare/index.js';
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
} from './compare/index.js';

// The snapshot workflow and the ports it runs against.
export {
  matchSnapshot,
  type Artifact,
  type MatchRequest,
  type MatchResult,
  type ScreenshotSource,
  type SnapshotStore,
  type Timeout,
  type Tolerance,
  type UpdateMode,
} from './snapshot/index.js';

// Errors: misuse throws one of these; a failed comparison never does.
export {
  ImageSizeError,
  InvalidImageError,
  InvalidOptionError,
  PerceptualError,
  isPerceptualError,
  PngDecodeError,
  type AnyPerceptualError,
  type ImageRole,
  type PerceptualErrorKind,
} from './errors.js';
