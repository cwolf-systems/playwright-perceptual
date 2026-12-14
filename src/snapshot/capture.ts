import { decodePng, type RgbaImage } from '../image/index.js';
import type { Comparison } from '../compare/index.js';
import { deadlineAfter, passed, pauseWithin, timeLeft } from './deadline.js';
import type { ScreenshotSource } from './ports.js';

/** @internal */
export interface Shot {
  readonly png: Buffer;
  readonly image: RgbaImage;
}

/**
 * A screenshot, or a baseline, whose PNG is decoded the first time its image is read.
 * @internal
 */
export function shotOf(png: Buffer, source: string): Shot {
  let image: RgbaImage | null = null;
  return {
    png,
    get image() {
      image ??= decodePng(png, source);
      return image;
    },
  };
}

/**
 * How one image compares with another under the active tolerance.
 * @internal
 */
export type Judgement =
  | { readonly kind: 'resized' }
  | { readonly kind: 'compared'; readonly comparison: Comparison; readonly agrees: boolean };

/** @internal */
export type Judge = (expected: RgbaImage, actual: RgbaImage) => Judgement;

/** @internal */
export type Capture =
  /** The first screenshot already matched the baseline. */
  | { readonly kind: 'matched'; readonly shot: Shot; readonly attempts: number }
  /** Two consecutive screenshots agreed. */
  | { readonly kind: 'stable'; readonly shot: Shot; readonly attempts: number }
  /** Screenshots kept changing until the timeout. */
  | {
      readonly kind: 'unstable';
      readonly shot: Shot;
      readonly previous: Shot;
      readonly last: Judgement;
      readonly attempts: number;
    };

/** @internal */
export type Wait = (ms: number) => Promise<void>;

/**
 * The time now, in milliseconds.
 * @internal
 */
export type Clock = () => number;

/**
 * Pauses after each capture; the last one repeats. Playwright waits 0, 100, 250 and 500 ms, then
 * 1000 ms, before each of its screenshots, so the first is taken at once and these come between.
 */
const PAUSES_MS = [100, 250, 500, 1000] as const;

const pauseAfter = (attempt: number): number => PAUSES_MS[Math.min(attempt, PAUSES_MS.length) - 1]!;

const sleep: Wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const agrees = (judgement: Judgement): boolean => judgement.kind === 'compared' && judgement.agrees;

/** Whether a screenshot matches the baseline: the same bytes, or pixels the judge accepts. */
const matches = (baseline: Shot, shot: Shot, judge: Judge): boolean =>
  shot.png.equals(baseline.png) || agrees(judge(baseline.image, shot.image));

/** Playwright's error for an action that ran out of time. */
const isTimeout = (error: unknown): boolean =>
  error instanceof Error && error.name === 'TimeoutError';

/** The last two screenshots, which differed, and how. */
type Unstable = Extract<Capture, { kind: 'unstable' }>;

/**
 * Captures until two consecutive screenshots agree, mirroring `toHaveScreenshot`: the first
 * capture is accepted at once if it already matches the baseline, which skips the second capture
 * on the common, passing path. A first capture whose PNG bytes are the baseline's matches without
 * either being decoded or compared.
 *
 * Screenshots that are still changing at the deadline are reported as unstable, with the last
 * two: no screenshot is started with no time left, and one that runs out of time is not taken
 * for a failure of its own once two have been compared.
 * @internal
 */
export async function captureStable(
  source: ScreenshotSource,
  judge: Judge,
  baseline: Shot | null,
  wait: Wait = sleep,
  now: Clock = Date.now,
): Promise<Capture> {
  const deadline = deadlineAfter(source.timeout, now());
  const over = (): boolean => passed(deadline, now());
  let previous: Shot | null = null;
  let unstable: Unstable | null = null;
  for (let attempts = 1; ; attempts++) {
    if (unstable !== null && over()) return unstable;
    let png: Buffer;
    try {
      png = await source.capture(timeLeft(deadline, now()));
    } catch (error) {
      if (unstable !== null && isTimeout(error) && over()) return unstable;
      throw error;
    }
    const shot = shotOf(png, 'screenshot');
    if (previous === null) {
      if (baseline !== null && matches(baseline, shot, judge)) {
        return { kind: 'matched', shot, attempts };
      }
    } else {
      const last = judge(previous.image, shot.image);
      if (agrees(last)) return { kind: 'stable', shot, attempts };
      unstable = { kind: 'unstable', shot, previous, last, attempts };
      if (over()) return unstable;
    }
    previous = shot;
    await wait(pauseWithin(deadline, pauseAfter(attempts), now()));
  }
}

/**
 * How a search for a screenshot that differs from the baseline ended.
 * @internal
 */
export type Difference =
  /** A screenshot differs from the baseline. */
  | { readonly kind: 'differs'; readonly attempts: number }
  /** The page changed, and its new screenshot still matches the baseline. */
  | { readonly kind: 'matches'; readonly attempts: number }
  /** Every screenshot matched the baseline until the deadline. */
  | { readonly kind: 'unchanged'; readonly attempts: number };

/**
 * Captures until a screenshot differs from the baseline, as Playwright 1.60's
 * `.not.toHaveScreenshot` does. The first screenshot is compared with the baseline. After that,
 * each is compared with the one before, and the first that changed decides, by whether it differs
 * from the baseline. A page that holds still matches until the deadline; with no deadline, it
 * waits for the page to change.
 * @internal
 */
export async function captureDifferent(
  source: ScreenshotSource,
  judge: Judge,
  baseline: Shot,
  wait: Wait = sleep,
  now: Clock = Date.now,
): Promise<Difference> {
  const deadline = deadlineAfter(source.timeout, now());
  const over = (): boolean => passed(deadline, now());
  let previous: Shot | null = null;
  for (let attempts = 1; ; attempts++) {
    if (previous !== null && over()) return { kind: 'unchanged', attempts: attempts - 1 };
    let png: Buffer;
    try {
      png = await source.capture(timeLeft(deadline, now()));
    } catch (error) {
      if (previous !== null && isTimeout(error) && over()) {
        return { kind: 'unchanged', attempts: attempts - 1 };
      }
      throw error;
    }
    const shot = shotOf(png, 'screenshot');
    if (previous === null) {
      if (!matches(baseline, shot, judge)) return { kind: 'differs', attempts };
    } else if (!matches(previous, shot, judge)) {
      return matches(baseline, shot, judge)
        ? { kind: 'matches', attempts }
        : { kind: 'differs', attempts };
    }
    previous = shot;
    await wait(pauseWithin(deadline, pauseAfter(attempts), now()));
  }
}
