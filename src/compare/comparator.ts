import { deltaE2000 } from '../color/ciede2000.js';
import { rgbToLab } from '../color/cielab.js';
import { ROUNDING_LEVELS, withinLevels } from '../color/rgb.js';

import { ImageSizeError, InvalidOptionError } from '../errors.js';
import { isAntialiasedEitherWay } from '../image/antialiasing.js';
import { assertRgbaImage, Raster } from '../image/raster.js';
import { createShiftDetector } from '../image/shift.js';
import type { ColorDifference, Lab } from '../color/types.js';
import type {
  ComparatorParts,
  CompareOptions,
  DeltaEStats,
  DiffedComparison,
  ImageComparator,
  PerceptualComparison,
  PixelCount,
} from './types.js';
import type { NoiseDetector, RgbaImage } from '../image/types.js';
import { DiffImage } from './diff-image.js';
import { Histogram } from './histogram.js';
import { notes, type Findings } from './notes.js';
import { resolveCompareOptions, type ResolvedCompareOptions } from './options.js';
import { Tally } from './tally.js';

// 0.01-wide bins keep percentiles to two decimals; sRGB colour differences stay under 128.
const BIN_WIDTH = 0.01;
const BIN_COUNT = 12_800;

// Screenshots repeat colours, and colour pairs, heavily, so CIELAB is cached by colour and ΔE by
// pair. Each cache is a fixed table indexed by a hash of its key: a lookup allocates nothing, and
// a collision only means computing again, so noisy images such as photographs cost no more memory.
const CACHE_BITS = 16;
const HASH = 0x9e3779b1;
const PAIR_HASH = 0x85ebca6b;
const PAIR_KEY_SHIFT = 2 ** 24;
const slot = (key: number): number => Math.imul(key, HASH) >>> (32 - CACHE_BITS);

const COMPLETE: PixelCount = { kind: 'complete' };
const STOPPED: PixelCount = { kind: 'stopped' };

/** A detector asked both ways round: expected against actual, then actual against expected. */
const bothWays =
  (detector: NoiseDetector): NoiseDetector =>
  (image, other, x, y) =>
    detector(image, other, x, y) || detector(other, image, x, y);

/**
 * The anti-aliasing detector for a part: the default when it is left out, none when it is null.
 * The default asks both ways round in one pass, sharing the check that a neighbour kept its
 * colour; a detector passed in is asked each way.
 */
function antialiasingFor(part: NoiseDetector | null | undefined): NoiseDetector | null {
  if (part === undefined) return isAntialiasedEitherWay;
  if (part === null) return null;
  return bothWays(part);
}

/** What makes the shift detector for a comparison: a fresh default one, the part, or none. */
function shiftDetectorFor(part: NoiseDetector | null | undefined): (() => NoiseDetector) | null {
  if (part === undefined) return createShiftDetector;
  if (part === null) return null;
  return () => part;
}

/** Compares images pixel by pixel by perceived colour difference. */
export class PerceptualComparator implements ImageComparator {
  private readonly options: ResolvedCompareOptions;
  private readonly colorDifference: ColorDifference;
  private readonly antialiasing: NoiseDetector | null;
  /** Makes the shift detector for one comparison: the default one keeps a tile cache per run. */
  private readonly shiftDetector: (() => NoiseDetector) | null;
  private readonly labColours = new Int32Array(1 << CACHE_BITS).fill(-1);
  private readonly labs = new Array<Lab | null>(1 << CACHE_BITS).fill(null);
  private readonly deltaPairs = new Float64Array(1 << CACHE_BITS).fill(-1);
  private readonly deltas = new Float64Array(1 << CACHE_BITS);

  constructor(options: CompareOptions = {}, parts: ComparatorParts = {}) {
    this.options = resolveCompareOptions(options, { shiftDetector: parts.shift !== null });
    this.colorDifference = parts.colorDifference ?? deltaE2000;
    this.antialiasing = this.options.ignoreAntialiasing
      ? antialiasingFor(parts.antialiasing)
      : null;
    this.shiftDetector = this.options.ignoreShifts ? shiftDetectorFor(parts.shift) : null;
  }

  compare(expected: RgbaImage, actual: RgbaImage, limit = Infinity): PerceptualComparison {
    return this.run(expected, actual, null, limit);
  }

  diff(expected: RgbaImage, actual: RgbaImage): PerceptualComparison & DiffedComparison {
    // Before the diff image is sized from them.
    assertRgbaImage(expected, 'expected');
    assertRgbaImage(actual, 'actual');
    const diff = new DiffImage(expected.width, expected.height);
    return { ...this.run(expected, actual, diff, Infinity), diff: diff.image };
  }

  private lab(rgb: number): Lab {
    const i = slot(rgb);
    if (this.labColours[i] !== rgb) {
      this.labColours[i] = rgb;
      this.labs[i] = rgbToLab(rgb);
    }
    return this.labs[i]!;
  }

  private delta(expected: number, actual: number): number {
    const i = slot(expected ^ Math.imul(actual, PAIR_HASH));
    const pair = expected * PAIR_KEY_SHIFT + actual;
    if (this.deltaPairs[i] !== pair) {
      const delta = this.colorDifference(this.lab(expected), this.lab(actual));
      // Checked here, once per colour pair: NaN or Infinity would read as a change with no
      // statistics, and a negative value as no change at all.
      if (!(Number.isFinite(delta) && delta >= 0)) {
        throw new InvalidOptionError(
          'colorDifference',
          delta,
          'a function giving finite numbers ≥ 0',
        );
      }
      this.deltaPairs[i] = pair;
      this.deltas[i] = delta;
    }
    return this.deltas[i]!;
  }

  private run(
    expectedImage: RgbaImage,
    actualImage: RgbaImage,
    diff: DiffImage | null,
    limit: number,
  ): PerceptualComparison {
    const expected = new Raster(expectedImage, 'expected');
    const actual = new Raster(actualImage, 'actual');
    if (expected.width !== actual.width || expected.height !== actual.height) {
      throw new ImageSizeError(expectedImage, actualImage);
    }
    const histogram = new Histogram(BIN_WIDTH, BIN_COUNT);
    const expectedWords = expected.words;
    const actualWords = actual.words;
    const shift = this.shiftDetector?.() ?? null;
    const tally = new Tally();
    let identical = 0;

    // Hot loop: once per pixel.
    for (let index = 0; index < expected.pixels; index++) {
      if (expectedWords && actualWords && expectedWords[index] === actualWords[index]) {
        identical++;
        diff?.unchanged(index, expected.rgb(index));
        continue;
      }
      const a = expected.rgb(index);
      const b = actual.rgb(index);
      const delta = a === b ? 0 : this.delta(a, b);
      histogram.add(delta);
      if (delta <= this.options.maxDeltaE) {
        diff?.unchanged(index, a);
        continue;
      }
      // Rounding alone can pass ΔE00 1 in dark and greyish colours.
      if (this.options.ignoreRounding && withinLevels(a, b, ROUNDING_LEVELS)) {
        tally.rounded++;
        diff?.rounded(index);
        continue;
      }
      const x = index % expected.width;
      const y = (index - x) / expected.width;
      if (this.antialiasing?.(expected, actual, x, y)) {
        tally.antialiased++;
        diff?.antialiased(index);
      } else if (shift?.(expected, actual, x, y)) {
        tally.shifted++;
        diff?.shifted(index);
      } else {
        tally.change(x, y, delta);
        diff?.changed(index);
        // Past the limit the verdict is known, and only a diff image would need the rest.
        if (tally.differing > limit) break;
      }
    }
    histogram.add(0, identical);

    const deltaE: DeltaEStats = {
      mean: histogram.mean,
      median: histogram.percentile(0.5),
      p95: histogram.percentile(0.95),
      p99: histogram.percentile(0.99),
      max: histogram.max,
    };
    const findings: Findings = {
      width: expected.width,
      height: expected.height,
      differing: tally.differing,
      rounded: tally.rounded,
      antialiased: tally.antialiased,
      shifted: tally.shifted,
      deltaE,
      peak: tally.peak(),
      bounds: tally.bounds(),
      count: tally.differing > limit ? STOPPED : COMPLETE,
    };
    return { ...findings, notes: notes(this.options.maxDeltaE, findings) };
  }
}

/** Compares two same-size images with the default comparator. */
export function compareImages(
  expected: RgbaImage,
  actual: RgbaImage,
  options?: CompareOptions,
): PerceptualComparison {
  return new PerceptualComparator(options).compare(expected, actual);
}
