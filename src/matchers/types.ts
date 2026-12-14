import type {
  ExpectMatcherState,
  Locator,
  MatcherReturnType,
  Page,
  PageScreenshotOptions,
} from '@playwright/test';
import type { CompareOptions, ImageComparator } from '../compare/index.js';
import type { RgbaImage } from '../image/index.js';
import type { Tolerance } from '../snapshot/index.js';

/** Options passed to `screenshot()`. */
export type CaptureOptions = Pick<
  PageScreenshotOptions,
  | 'animations'
  | 'caret'
  | 'clip'
  | 'fullPage'
  | 'mask'
  | 'maskColor'
  | 'omitBackground'
  | 'scale'
  | 'style'
>;

/**
 * Who judges: the perceptual comparator, which the `CompareOptions` configure, or another
 * `ImageComparator` in its place, which none of them would configure, so none may be given.
 */
export type ComparatorChoice =
  | (CompareOptions & { readonly comparator?: never })
  | ({
      /** Judges in place of the perceptual comparator. */
      readonly comparator: ImageComparator;
    } & {
      readonly [Option in keyof CompareOptions]?: never;
    });

/**
 * An assertion's choice under a suite that brings its own comparator: another comparator, or
 * none, and no comparison options, since the suite's comparator would ignore them.
 */
export type ComparatorOverride = { readonly comparator?: ImageComparator } & {
  readonly [Option in keyof CompareOptions]?: never;
};

/**
 * Any choice, as the matchers' code reads options before checking them: a comparator, comparison
 * options, or both, which it refuses at run time for callers the types don't reach.
 * @internal
 */
export type AnyChoice = CompareOptions & { readonly comparator?: ImageComparator };

/** What an assertion under a suite made with `Defaults` may choose. */
export type ChoiceUnder<Defaults extends MatcherDefaults> = Defaults extends {
  readonly comparator: ImageComparator;
}
  ? ComparatorOverride
  : ComparatorChoice;

/** A screenshot assertion's settings, apart from who judges. */
export interface ScreenshotSettings extends Tolerance, CaptureOptions {
  /** How long to wait for a stable screenshot. Default: the expect timeout; 0 waits without limit. */
  readonly timeout?: number;
}

/** A pixel assertion's settings, apart from who judges. */
export interface PixelSettings {
  /** Share of pixels that must count as unchanged. */
  readonly within?: number;
}

export type PerceptualScreenshotOptions<Choice = ComparatorChoice> = ScreenshotSettings & Choice;

export type PerceptualPixelOptions<Choice = ComparatorChoice> = PixelSettings & Choice;

/** Defaults for every assertion made with one set of matchers. */
export type MatcherDefaults = Omit<ScreenshotSettings, 'clip' | 'mask'> &
  PixelSettings &
  ComparatorChoice;

export type ToMatchPerceptually<Choice = ComparatorChoice> = (
  this: ExpectMatcherState,
  target: Page | Locator,
  name: string,
  options?: PerceptualScreenshotOptions<Choice>,
) => Promise<MatcherReturnType>;

export type ToBePerceptuallyNear<Choice = ComparatorChoice> = (
  this: ExpectMatcherState,
  actual: RgbaImage,
  expected: RgbaImage,
  options?: PerceptualPixelOptions<Choice>,
) => MatcherReturnType;

/**
 * The matchers `expect.extend` adds, whose assertions choose a comparator as `Choice` allows. A
 * type alias, not an interface: `expect.extend` takes a
 * `Record<string, …>`, and only aliases get the implicit index signature that needs.
 */
export type PerceptualMatchers<Choice = ComparatorChoice> = {
  readonly toMatchPerceptually: ToMatchPerceptually<Choice>;
  readonly toBePerceptuallyNear: ToBePerceptuallyNear<Choice>;
};
