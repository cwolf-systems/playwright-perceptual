import type {
  ExpectMatcherState,
  Locator,
  LocatorScreenshotOptions,
  MatcherReturnType,
  Page,
  PageScreenshotOptions,
} from '@playwright/test';
import { expectDifference, matchSnapshot } from '../snapshot/index.js';
import type { MatcherDefaults, PerceptualScreenshotOptions, ToMatchPerceptually } from './types.js';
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

/** Playwright's screenshot timeout, where 0 means none. */
const playwrightTimeout = (timeoutMs: number): number =>
  Number.isFinite(timeoutMs) ? Math.max(1, Math.ceil(timeoutMs)) : 0;

function screenshotOf(
  target: Page | Locator,
  options: PerceptualScreenshotOptions,
): (timeoutMs: number) => Promise<Buffer> {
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
  return async (timeoutMs) => {
    await nextFrames(page);
    const timeout = playwrightTimeout(timeoutMs);
    return isPage(target)
      ? target.screenshot({ ...pageOptions, timeout })
      : target.screenshot({ ...shared, timeout });
  };
}

/** @internal */
export function createToMatchPerceptually(defaults: MatcherDefaults): ToMatchPerceptually {
  return async function toMatchPerceptually(
    this: ExpectMatcherState,
    target: Page | Locator,
    name: string,
    overrides: PerceptualScreenshotOptions = {},
  ): Promise<MatcherReturnType> {
    const options = resolveMatcherOptions(defaults, overrides);
    const { store, mode, announce } = envFromTestInfo(name);
    const comparator = comparatorFor(options);
    const capture = screenshotOf(target, options);
    const hint = this.utils.matcherHint(NAME, undefined, name, { isNot: this.isNot });
    // In Playwright a timeout of 0 means none.
    const timeout = options.timeout ?? this.timeout;
    const timeoutMs = timeout === 0 ? Number.POSITIVE_INFINITY : timeout;

    if (this.isNot) {
      // Playwright inverts `pass` for .not: it is whether the screenshot matches.
      const difference = await expectDifference({
        source: { capture, timeoutMs },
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
      source: { capture, timeoutMs },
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
