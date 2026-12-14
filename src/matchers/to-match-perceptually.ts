import type {
  ExpectMatcherState,
  Locator,
  LocatorScreenshotOptions,
  MatcherReturnType,
  Page,
  PageScreenshotOptions,
} from '@playwright/test';
import { expectDifference, matchSnapshot, type Timeout } from '../snapshot/index.js';
import type {
  AnyChoice,
  MatcherDefaults,
  PerceptualScreenshotOptions,
  ToMatchPerceptually,
} from './types.js';
import { envFromTestInfo } from './env.js';
import { CAPTURE_DEFAULTS, comparatorFor, resolveMatcherOptions } from './options.js';

const NAME = 'toMatchPerceptually';

const isPage = (target: Page | Locator): target is Page => 'mainFrame' in target;

/** Evaluated in the page: settles once two more frames have been drawn. */
const TWO_FRAMES =
  'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))';

/** Lets the page draw two more frames, so a capture doesn't land mid-render. */
async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(TWO_FRAMES);
}

/** Playwright's screenshot timeout, where 0 means none, and a limit is at least 1 ms. */
const playwrightTimeout = (timeout: Timeout): number =>
  timeout.kind === 'unlimited' ? 0 : Math.max(1, Math.ceil(timeout.ms));

/** A timeout as Playwright's options give it, where 0 means none. */
const timeoutOf = (ms: number): Timeout =>
  ms === 0 ? { kind: 'unlimited' } : { kind: 'limited', ms };

function screenshotOf(
  target: Page | Locator,
  options: PerceptualScreenshotOptions<AnyChoice>,
): (timeout: Timeout) => Promise<Buffer> {
  const { animations, caret, scale, mask, maskColor, omitBackground, style, fullPage, clip } = {
    ...CAPTURE_DEFAULTS,
    ...options,
  };
  const shared: LocatorScreenshotOptions = {
    animations,
    caret,
    scale,
    ...(mask && { mask }),
    ...(maskColor && { maskColor }),
    ...(omitBackground && { omitBackground }),
    ...(style && { style }),
  };
  const page = isPage(target) ? target : target.page();
  const pageOptions: PageScreenshotOptions = {
    ...shared,
    ...(fullPage && { fullPage }),
    ...(clip && { clip }),
  };
  return async (left) => {
    await nextFrames(page);
    const timeout = playwrightTimeout(left);
    return isPage(target)
      ? target.screenshot({ ...pageOptions, timeout })
      : target.screenshot({ ...shared, timeout });
  };
}

/** @internal */
export function createToMatchPerceptually(
  defaults: MatcherDefaults,
): ToMatchPerceptually<AnyChoice> {
  return async function toMatchPerceptually(
    this: ExpectMatcherState,
    target: Page | Locator,
    name: string,
    overrides: PerceptualScreenshotOptions<AnyChoice> = {},
  ): Promise<MatcherReturnType> {
    const options = resolveMatcherOptions(defaults, overrides);
    const { store, mode, announce } = envFromTestInfo(name);
    const comparator = comparatorFor(options);
    const capture = screenshotOf(target, options);
    const hint = this.utils.matcherHint(NAME, undefined, name, { isNot: this.isNot });
    const timeout = timeoutOf(options.timeout ?? this.timeout);

    if (this.isNot) {
      // Playwright inverts `pass` for .not: it is whether the screenshot matches.
      const difference = await expectDifference({
        source: { capture, timeout },
        store,
        comparator,
        tolerance: options,
      });
      return {
        pass: !difference.differs,
        name: NAME,
        message: () => `${hint}\n\n${difference.message}`,
      };
    }

    const result = await matchSnapshot({
      source: { capture, timeout },
      store,
      comparator,
      tolerance: options,
      mode,
    });
    if (result.pass && result.wroteBaseline) announce(`${store.location} updated.`);
    return {
      pass: result.pass,
      name: NAME,
      message: () => `${hint}\n\n${result.message}`,
      log: [...result.log],
    };
  };
}
