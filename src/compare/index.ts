// What other modules may import from compare/. The public part is named again in ../core.ts; the
// rest is shared inside the package only.

export { compareImages, PerceptualComparator } from './comparator.js';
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
} from './types.js';

// Not public: shared with the modules above, tagged so the published types leave it out.
/** @internal */
export { describeComparison, describeSize } from './notes.js';
/** @internal */
export { validateCompareOptions } from './options.js';
