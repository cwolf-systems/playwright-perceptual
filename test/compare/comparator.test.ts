import { describe, expect, it } from 'vitest';
import { compareImages, PerceptualComparator } from '../../src/compare/comparator.js';
import { ImageSizeError, InvalidOptionError } from '../../src/errors.js';
import type { RgbaImage } from '../../src/image/types.js';
import { pixelAt, setPixel, solid, type Rgba } from '../helpers.js';

const GREY: Rgba = [128, 128, 128, 255];

function edge(greyAt: number): RgbaImage {
  const image = solid(9, 9, [255, 255, 255, 255]);
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x <= greyAt; x++) setPixel(image, x, y, x < greyAt ? [0, 0, 0, 255] : GREY);
  }
  return image;
}

describe('PerceptualComparator', () => {
  it('reports nothing for identical images', () => {
    const result = compareImages(solid(8, 8, GREY), solid(8, 8, GREY));
    expect(result.differing).toBe(0);
    expect(result.deltaE).toEqual({ mean: 0, median: 0, p95: 0, p99: 0, max: 0 });
  });

  it('counts a pixel only past the tolerance', () => {
    const actual = solid(4, 4, GREY);
    setPixel(actual, 1, 1, [129, 129, 129, 255]);
    setPixel(actual, 2, 2, [160, 128, 128, 255]);
    const result = compareImages(solid(4, 4, GREY), actual);
    expect(result.differing).toBe(1);
    expect(result.deltaE.max).toBeGreaterThan(5);
  });

  it('honours a looser tolerance', () => {
    const actual = solid(2, 2, GREY);
    setPixel(actual, 0, 0, [134, 128, 128, 255]);
    expect(compareImages(solid(2, 2, GREY), actual).differing).toBe(1);
    expect(compareImages(solid(2, 2, GREY), actual, { maxDeltaE: 5 }).differing).toBe(0);
  });

  it('reports the distribution of differences, not only a count', () => {
    const actual = solid(10, 10, GREY);
    for (let x = 0; x < 10; x++) setPixel(actual, x, 0, [140, 128, 128, 255]);
    const { deltaE } = compareImages(solid(10, 10, GREY), actual);
    expect(deltaE.median).toBe(0);
    expect(deltaE.p95).toBeCloseTo(deltaE.max, 1);
    expect(deltaE.mean).toBeCloseTo(deltaE.max / 10, 6);
  });

  it('sets a shifted anti-aliased edge aside, unless told not to', () => {
    const ignored = compareImages(edge(4), edge(5));
    expect(ignored.differing).toBe(0);
    expect(ignored.antialiased).toBe(18);
    const asShift = compareImages(edge(4), edge(5), { ignoreAntialiasing: false });
    expect(asShift.shifted).toBe(18);
    const counted = { ignoreAntialiasing: false, ignoreShifts: false };
    expect(compareImages(edge(4), edge(5), counted).differing).toBe(18);
  });

  it('counts a colour that was not there before as a change, not a shift', () => {
    const actual = edge(4);
    setPixel(actual, 7, 4, [200, 40, 40, 255]);
    const result = compareImages(edge(4), actual);
    expect(result.differing).toBe(1);
    expect(result.shifted).toBe(0);
  });

  it('sets aside a pixel no channel of which moved by more than one level, unless told not to', () => {
    // A greyish cyan one level up in green and down in blue: past ΔE00 1, within rounding.
    const dark: Rgba = [69, 123, 136, 255];
    const actual = solid(3, 3, dark);
    setPixel(actual, 1, 1, [69, 124, 135, 255]);
    const ignored = compareImages(solid(3, 3, dark), actual);
    expect(ignored.deltaE.max).toBeGreaterThan(1);
    expect(ignored).toMatchObject({ rounded: 1, differing: 0, shifted: 0 });
    expect(compareImages(solid(3, 3, dark), actual, { ignoreRounding: false }).rounded).toBe(0);
    const none = { ignoreAntialiasing: false, ignoreShifts: false };
    expect(
      compareImages(solid(3, 3, dark), actual, { ...none, ignoreRounding: true }),
    ).toMatchObject({ rounded: 1, differing: 0 });
    setPixel(actual, 1, 1, [69, 125, 135, 255]);
    expect(
      compareImages(solid(3, 3, dark), actual, { ...none, ignoreRounding: true }).differing,
    ).toBe(1);
  });

  it('counts rounding by default once shift tolerance is off, as 0.1.0 did', () => {
    const dark: Rgba = [69, 123, 136, 255];
    const actual = solid(3, 3, dark);
    setPixel(actual, 1, 1, [69, 124, 135, 255]);
    const none = { ignoreAntialiasing: false, ignoreShifts: false };
    expect(compareImages(solid(3, 3, dark), actual, none)).toMatchObject({
      rounded: 0,
      differing: 1,
    });
    const noShift = new PerceptualComparator({}, { shift: null });
    expect(noShift.compare(solid(3, 3, dark), actual)).toMatchObject({ rounded: 0, differing: 1 });
    // With shift tolerance on, rounding still covers a lowered threshold: 0.1.0 took these
    // pixels for shifts.
    const strictThreshold = compareImages(solid(3, 3, dark), actual, { maxDeltaE: 0.5 });
    expect(strictThreshold).toMatchObject({ rounded: 1, differing: 0 });
  });

  it('counts ground beside an edge changed by 6 to 32 levels, as 0.1.0 does', () => {
    // A dark shape at grey 40 on ground at 200; the first one or two columns of ground beside it
    // change. Lighter, a single column is a colour no move brings there; two columns either way
    // keep a colour across a width no edge pixel spans.
    const ground = (columns: number, d: number) => {
      const image = solid(40, 10, [200, 200, 200, 255]);
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 20 + columns; x++) {
          const v = x < 20 ? 40 : 200 + d;
          setPixel(image, x, y, [v, v, v, 255]);
        }
      }
      return image;
    };
    for (const d of [6, 8, 12, 16, 24, 32]) {
      expect(compareImages(ground(1, 0), ground(1, d)).differing).toBe(10);
      expect(compareImages(ground(2, 0), ground(2, d)).differing).toBe(20);
      expect(compareImages(ground(2, 0), ground(2, -d)).differing).toBe(20);
    }
  });

  it('judges transparent pixels as they appear over white', () => {
    expect(
      compareImages(solid(2, 2, [0, 0, 0, 0]), solid(2, 2, [255, 255, 255, 255])).differing,
    ).toBe(0);
  });

  it('paints changes red, anti-aliasing yellow, shifts blue, rounding pale blue, the rest faded', () => {
    const actual = edge(5);
    setPixel(actual, 8, 0, [255, 0, 0, 255]);
    const { diff } = new PerceptualComparator().diff(edge(4), actual);
    expect(pixelAt(diff, 8, 0)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(diff, 4, 4)).toEqual([255, 255, 0, 255]);
    expect(pixelAt(diff, 8, 8)[0]).toBeGreaterThan(240);
    const shifts = new PerceptualComparator({ ignoreAntialiasing: false });
    expect(pixelAt(shifts.diff(edge(4), edge(5)).diff, 4, 4)).toEqual([0, 160, 255, 255]);
    const rounded = solid(1, 1, [69, 124, 135, 255]);
    const roundingDiff = new PerceptualComparator().diff(solid(1, 1, [69, 123, 136, 255]), rounded);
    expect(pixelAt(roundingDiff.diff, 0, 0)).toEqual([150, 200, 240, 255]);
  });

  it('takes its colour difference and noise detectors as parts', () => {
    const actual = solid(2, 2, GREY);
    setPixel(actual, 0, 0, [0, 0, 0, 255]);
    const never = new PerceptualComparator({}, { colorDifference: () => 0 });
    expect(never.compare(solid(2, 2, GREY), actual).differing).toBe(0);
    const everyEdge = new PerceptualComparator({}, { antialiasing: () => true });
    expect(everyEdge.compare(solid(2, 2, GREY), actual).antialiased).toBe(1);
    // A detector passed in is asked each way round, the images swapped.
    const asked: [unknown, unknown][] = [];
    const recording = new PerceptualComparator(
      {},
      {
        antialiasing: (image, other) => {
          asked.push([image, other]);
          return false;
        },
      },
    );
    recording.compare(solid(2, 2, GREY), actual);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toEqual([asked[0]![1], asked[0]![0]]);
    const everyShift = new PerceptualComparator({}, { antialiasing: null, shift: () => true });
    expect(everyShift.compare(solid(2, 2, GREY), actual).shifted).toBe(1);
    const noDetectors = new PerceptualComparator({}, { antialiasing: null, shift: null });
    expect(noDetectors.compare(edge(4), edge(5)).differing).toBe(18);
  });

  it.each([Number.NaN, -3, Number.POSITIVE_INFINITY])(
    'refuses a colour difference that gives %d',
    (value) => {
      const comparator = new PerceptualComparator({}, { colorDifference: () => value });
      const actual = solid(2, 2, GREY);
      setPixel(actual, 0, 0, [200, 40, 40, 255]);
      expect(() => comparator.compare(solid(2, 2, GREY), actual)).toThrow(
        'colorDifference must be a function giving finite numbers ≥ 0, got ' + String(value),
      );
    },
  );

  it('explains its result in notes, mentioning pixels it set aside only when there are some', () => {
    const [summary, ...rest] = compareImages(solid(2, 2, GREY), solid(2, 2, GREY)).notes;
    expect(summary).toBe(
      'Changed means ΔE00 above 1. Over all pixels: median 0.00, p95 0.00, p99 0.00, max 0.00.',
    );
    expect(rest).toEqual([]);
    expect(compareImages(edge(4), edge(5)).notes).toContain(
      '18 anti-aliased pixels were not counted.',
    );
    expect(compareImages(edge(4), edge(5), { ignoreAntialiasing: false }).notes).toContain(
      '18 pixels shifted by less than a pixel were not counted.',
    );
    const rounded = solid(2, 1, [69, 124, 135, 255]);
    expect(compareImages(solid(2, 1, [69, 123, 136, 255]), rounded).notes).toContain(
      '2 pixels within one level in every channel were not counted.',
    );
  });

  it('stops counting once past a limit, and says the statistics cover what it read', () => {
    const changed = solid(4, 4, [200, 40, 40, 255]);
    const stopped = new PerceptualComparator().compare(solid(4, 4, GREY), changed, 2);
    expect(stopped).toMatchObject({ differing: 3, count: { kind: 'stopped' } });
    expect(stopped.notes[0]).toMatch(/^Changed means ΔE00 above 1\. Over the pixels read before/);
    const full = new PerceptualComparator().compare(solid(4, 4, GREY), changed, 16);
    expect(full).toMatchObject({ differing: 16, count: { kind: 'complete' } });
  });

  it('refuses images of different sizes, and options out of range', () => {
    expect(() => compareImages(solid(2, 2, GREY), solid(3, 2, GREY))).toThrow(ImageSizeError);
    expect(() => new PerceptualComparator({ maxDeltaE: -1 })).toThrow(InvalidOptionError);
  });
});

describe('where the counted pixels are', () => {
  const RED: Rgba = [200, 40, 40, 255];
  const PINK: Rgba = [160, 100, 100, 255];

  it('reports the largest counted change and the box around every counted pixel', () => {
    const changed = solid(20, 10, GREY);
    setPixel(changed, 3, 2, PINK);
    setPixel(changed, 15, 7, RED);
    setPixel(changed, 9, 4, PINK);
    const result = compareImages(solid(20, 10, GREY), changed);
    expect(result.differing).toBe(3);
    expect(result.peak).toEqual({ x: 15, y: 7, deltaE: result.deltaE.max });
    expect(result.bounds).toEqual({ x: 3, y: 2, width: 13, height: 6 });
  });

  it('takes the first pixel in reading order when two differ equally', () => {
    const changed = solid(8, 8, GREY);
    setPixel(changed, 6, 1, RED);
    setPixel(changed, 2, 5, RED);
    const { peak, bounds } = compareImages(solid(8, 8, GREY), changed);
    expect(peak).toMatchObject({ x: 6, y: 1 });
    expect(bounds).toEqual({ x: 2, y: 1, width: 5, height: 5 });
  });

  it('leaves out pixels set aside, and reports nothing where nothing counted', () => {
    const changed = solid(10, 4, [69, 123, 136, 255]);
    // Within one level in every channel: rounding, set aside.
    setPixel(changed, 0, 0, [70, 124, 135, 255]);
    setPixel(changed, 8, 3, RED);
    const expected = solid(10, 4, [69, 123, 136, 255]);
    const result = compareImages(expected, changed, { maxDeltaE: 0 });
    expect(result.rounded).toBe(1);
    expect(result.bounds).toEqual({ x: 8, y: 3, width: 1, height: 1 });
    const none = compareImages(expected, expected);
    expect(none.peak).toBeNull();
    expect(none.bounds).toBeNull();
    expect(none.notes.some((line) => line.startsWith('Largest counted change'))).toBe(false);
  });

  it('leaves out anti-aliased pixels too', () => {
    const changed = edge(5);
    setPixel(changed, 8, 8, RED);
    const result = compareImages(edge(4), changed);
    expect(result.antialiased).toBeGreaterThan(0);
    expect(result.bounds).toEqual({ x: 8, y: 8, width: 1, height: 1 });
  });

  it('says where in its notes', () => {
    const changed = solid(6, 6, GREY);
    setPixel(changed, 1, 2, RED);
    setPixel(changed, 4, 3, RED);
    const result = compareImages(solid(6, 6, GREY), changed);
    expect(result.notes).toContain(
      `Largest counted change: ΔE00 ${result.deltaE.max.toFixed(2)} at x 1, y 2. ` +
        'Counted pixels lie within x 1–4, y 2–3.',
    );
  });

  it('covers only the pixels read before counting stopped at a limit', () => {
    const changed = solid(4, 4, RED);
    const stopped = new PerceptualComparator().compare(solid(4, 4, GREY), changed, 2);
    expect(stopped.count).toEqual({ kind: 'stopped' });
    expect(stopped.bounds).toEqual({ x: 0, y: 0, width: 3, height: 1 });
    expect(stopped.peak).toMatchObject({ x: 0, y: 0 });
  });

  it('reports the same from a diff as from a comparison', () => {
    const changed = solid(5, 5, GREY);
    setPixel(changed, 2, 3, RED);
    const comparator = new PerceptualComparator();
    const { peak, bounds } = comparator.diff(solid(5, 5, GREY), changed);
    expect({ peak, bounds }).toEqual({
      peak: comparator.compare(solid(5, 5, GREY), changed).peak,
      bounds: { x: 2, y: 3, width: 1, height: 1 },
    });
  });
});
