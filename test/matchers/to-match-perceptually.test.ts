import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Locator, Page, PageScreenshotOptions } from '@playwright/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageComparator } from '../../src/compare/types.js';
import { InvalidOptionError } from '../../src/errors.js';
import { encodePng } from '../../src/image/png.js';
import { createToMatchPerceptually } from '../../src/matchers/to-match-perceptually.js';
import type { UpdateMode } from '../../src/snapshot/types.js';
import { solid } from '../helpers.js';
import { matcherState } from './state.js';

const GREY = encodePng(solid(4, 4, [128, 128, 128, 255]));
const RED = encodePng(solid(4, 4, [200, 40, 40, 255]));
const WIDE = encodePng(solid(6, 4, [128, 128, 128, 255]));

interface Attachment {
  readonly name: string;
  readonly path: string;
  readonly contentType: string;
}

/** The part of Playwright's `TestInfo` the matcher reads, writing under a temporary folder. */
class FakeTestInfo {
  readonly attachments: Attachment[] = [];
  readonly snapshotKinds: string[] = [];
  readonly config: { updateSnapshots: UpdateMode; version: string } = {
    updateSnapshots: 'missing',
    version: '1.64.0',
  };

  constructor(readonly dir: string) {}

  snapshotPath(name: string, options: { kind: string }): string {
    this.snapshotKinds.push(options.kind);
    return join(this.dir, 'snapshots', name);
  }

  outputPath(name: string): string {
    return join(this.dir, 'output', name);
  }

  attach(name: string, options: { path: string; contentType: string }): Promise<void> {
    this.attachments.push({ name, ...options });
    return Promise.resolve();
  }
}

// What the mocked `test.info()` returns: each test's own `FakeTestInfo`.
const playwright = vi.hoisted((): { info: unknown } => ({ info: undefined }));
vi.mock('@playwright/test', () => ({ test: { info: () => playwright.info } }));

/** A page showing `shots` in turn, repeating the last, and recording each screenshot's options. */
function fakePage(...shots: Buffer[]) {
  const options: PageScreenshotOptions[] = [];
  const events: string[] = [];
  let i = 0;
  const page = {
    mainFrame: () => null,
    evaluate: () => {
      events.push('frames');
      return Promise.resolve();
    },
    screenshot: (given: PageScreenshotOptions) => {
      events.push('screenshot');
      options.push(given);
      return Promise.resolve(shots[Math.min(i++, shots.length - 1)]!);
    },
  };
  return { page: page as unknown as Page, options, events };
}

/** A locator on `page`, recording its screenshots' options. */
function fakeLocator(page: Page, shot: Buffer) {
  const options: PageScreenshotOptions[] = [];
  const locator = {
    page: () => page,
    screenshot: (given: PageScreenshotOptions) => {
      options.push(given);
      return Promise.resolve(shot);
    },
  };
  return { locator: locator as unknown as Locator, options };
}

describe('toMatchPerceptually', () => {
  let info: FakeTestInfo;
  let baseline: string;
  const toMatchPerceptually = createToMatchPerceptually({});

  beforeEach(() => {
    info = new FakeTestInfo(mkdtempSync(join(tmpdir(), 'perceptual-matcher-')));
    playwright.info = info;
    baseline = join(info.dir, 'snapshots', 'shot.png');
  });

  afterEach(() => {
    rmSync(info.dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function saveBaseline(png: Buffer): void {
    mkdirSync(dirname(baseline), { recursive: true });
    writeFileSync(baseline, png);
  }

  it('passes a screenshot that matches its baseline, with a hint and a log', async () => {
    saveBaseline(GREY);
    const result = await toMatchPerceptually.call(matcherState(), fakePage(GREY).page, 'shot');
    expect(result.pass).toBe(true);
    expect(result.name).toBe('toMatchPerceptually');
    expect(result.message()).toBe('toMatchPerceptually\n\nThe screenshot matches its baseline.');
    expect(result.log).toEqual([
      'waiting up to 5000 ms for a stable screenshot',
      'matched after 1 screenshot',
    ]);
    expect(info.snapshotKinds).toEqual(['screenshot']);
  });

  it('fails a visible change, attaching the baseline, the screenshot and a diff', async () => {
    saveBaseline(GREY);
    const result = await toMatchPerceptually.call(matcherState(), fakePage(RED).page, 'shot');
    expect(result.pass).toBe(false);
    expect(result.message()).toMatch(
      /^toMatchPerceptually\n\n16 pixels \(100\.00% of the image\) changed\.\n/,
    );
    expect(info.attachments).toEqual([
      { name: 'shot-expected.png', path: baseline, contentType: 'image/png' },
      {
        name: 'shot-actual.png',
        path: join(info.dir, 'output', 'shot-actual.png'),
        contentType: 'image/png',
      },
      {
        name: 'shot-diff.png',
        path: join(info.dir, 'output', 'shot-diff.png'),
        contentType: 'image/png',
      },
    ]);
    expect(readFileSync(join(info.dir, 'output', 'shot-actual.png'))).toEqual(RED);
    expect(readFileSync(baseline)).toEqual(GREY);
  });

  it('takes a name with or without .png', async () => {
    saveBaseline(GREY);
    const result = await toMatchPerceptually.call(matcherState(), fakePage(GREY).page, 'shot.PNG');
    expect(result.pass).toBe(true);
  });

  it('takes the suite defaults, which an assertion overrides', async () => {
    saveBaseline(GREY);
    const tolerant = createToMatchPerceptually({ maxDeltaE: 200 });
    expect((await tolerant.call(matcherState(), fakePage(RED).page, 'shot')).pass).toBe(true);
    const strict = await tolerant.call(matcherState(), fakePage(RED).page, 'shot', {
      maxDeltaE: 1,
    });
    expect(strict.pass).toBe(false);
    const allowing = createToMatchPerceptually({ maxDiffPixels: 16 });
    expect((await allowing.call(matcherState(), fakePage(RED).page, 'shot')).pass).toBe(true);
  });

  it('uses a comparator it is given in place of the perceptual one', async () => {
    saveBaseline(GREY);
    let calls = 0;
    const lenient: ImageComparator = {
      compare: (expected) => {
        calls++;
        return { width: expected.width, height: expected.height, differing: 0, notes: [] };
      },
      diff: () => {
        throw new Error('not called');
      },
    };
    const result = await toMatchPerceptually.call(matcherState(), fakePage(RED).page, 'shot', {
      comparator: lenient,
    });
    expect(result.pass).toBe(true);
    expect(calls).toBe(1);
  });

  it('lets the page draw two frames before each screenshot', async () => {
    saveBaseline(GREY);
    const shown = fakePage(RED, GREY, GREY);
    await toMatchPerceptually.call(matcherState(), shown.page, 'shot');
    expect(shown.events).toEqual([
      'frames',
      'screenshot',
      'frames',
      'screenshot',
      'frames',
      'screenshot',
    ]);
  });

  it("captures with toHaveScreenshot's defaults, and passes page options only to pages", async () => {
    saveBaseline(GREY);
    const shown = fakePage(GREY);
    await toMatchPerceptually.call(matcherState(), shown.page, 'shot');
    expect(shown.options[0]).toEqual({
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      timeout: expect.any(Number) as number,
    });

    const page = fakePage(GREY);
    const clip = { x: 0, y: 0, width: 4, height: 4 };
    const mask = [] as Locator[];
    await toMatchPerceptually.call(matcherState(), page.page, 'shot', {
      animations: 'allow',
      caret: 'initial',
      scale: 'device',
      mask,
      maskColor: '#f0f',
      omitBackground: true,
      style: 'p { color: red }',
      fullPage: true,
      clip,
    });
    expect(page.options[0]).toEqual({
      animations: 'allow',
      caret: 'initial',
      scale: 'device',
      mask,
      maskColor: '#f0f',
      omitBackground: true,
      style: 'p { color: red }',
      fullPage: true,
      clip,
      timeout: expect.any(Number) as number,
    });

    const element = fakeLocator(page.page, GREY);
    await toMatchPerceptually.call(matcherState(), element.locator, 'shot', {
      fullPage: true,
      clip,
      omitBackground: true,
    });
    expect(element.options[0]).toEqual({
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      omitBackground: true,
      timeout: expect.any(Number) as number,
    });
    // The locator's page draws the frames.
    expect(page.events.at(-1)).toBe('frames');
  });

  it("gives screenshots the expect timeout's remainder, or the option's", async () => {
    saveBaseline(GREY);
    const byState = fakePage(GREY);
    await toMatchPerceptually.call(matcherState(false, 3_000), byState.page, 'shot');
    expect(byState.options[0]!.timeout).toBeGreaterThan(2_000);
    expect(byState.options[0]!.timeout).toBeLessThanOrEqual(3_000);

    const byOption = fakePage(GREY);
    await toMatchPerceptually.call(matcherState(false, 3_000), byOption.page, 'shot', {
      timeout: 700,
    });
    expect(byOption.options[0]!.timeout).toBeGreaterThan(0);
    expect(byOption.options[0]!.timeout).toBeLessThanOrEqual(700);
  });

  it('checks its options before it captures anything', async () => {
    saveBaseline(GREY);
    const shown = fakePage(GREY);
    await expect(
      toMatchPerceptually.call(matcherState(), shown.page, 'shot', { timeout: -1 }),
    ).rejects.toThrow(InvalidOptionError);
    const lenient: ImageComparator = {
      compare: () => ({ width: 4, height: 4, differing: 0, notes: [] }),
      diff: () => {
        throw new Error('not called');
      },
    };
    await expect(
      toMatchPerceptually.call(matcherState(true), shown.page, 'shot', {
        comparator: lenient,
        maxDeltaE: 2,
      }),
    ).rejects.toThrow(InvalidOptionError);
    expect(shown.options).toEqual([]);
  });

  it('refuses a pixel limit out of range with .not, even when the screenshot changed size', async () => {
    saveBaseline(GREY);
    for (const limit of [{ maxDiffPixels: -1 }, { maxDiffPixelRatio: 2 }]) {
      await expect(
        toMatchPerceptually.call(matcherState(true), fakePage(WIDE).page, 'shot', limit),
      ).rejects.toThrow(InvalidOptionError);
    }
  });

  it('takes a timeout of 0 as none, as Playwright does', async () => {
    saveBaseline(GREY);
    const shown = fakePage(GREY);
    const result = await toMatchPerceptually.call(matcherState(false, 0), shown.page, 'shot');
    expect(shown.options[0]!.timeout).toBe(0);
    expect(result.log).toContain('waiting for a stable screenshot');
  });

  it('fails when screenshots keep changing, giving the timeout', async () => {
    saveBaseline(GREY);
    const result = await toMatchPerceptually.call(
      matcherState(),
      fakePage(RED, GREY, RED, GREY, RED).page,
      'shot',
      { timeout: 30 },
    );
    expect(result.pass).toBe(false);
    expect(result.message()).toMatch(
      /^toMatchPerceptually\n\nScreenshots kept changing for 30 ms\./,
    );
  });

  describe('a missing baseline', () => {
    it('is written and passes from Playwright 1.64 when only missing baselines are updated', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const result = await toMatchPerceptually.call(matcherState(), fakePage(GREY).page, 'shot');
      expect(result.pass).toBe(true);
      expect(result.message()).toBe(`toMatchPerceptually\n\nUpdated ${baseline}.`);
      expect(readFileSync(baseline)).toEqual(GREY);
      expect(log).toHaveBeenCalledWith(`${baseline} updated.`);
    });

    it("is written and fails before 1.64, where 'missing' meant what 'default' does now", async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      info.config.version = '1.63.0';
      const result = await toMatchPerceptually.call(matcherState(), fakePage(GREY).page, 'shot');
      expect(result.pass).toBe(false);
      expect(result.message()).toBe(
        `toMatchPerceptually\n\nA baseline didn't exist at ${baseline}; wrote the actual screenshot.`,
      );
      expect(existsSync(baseline)).toBe(true);
      expect(log).not.toHaveBeenCalled();
    });

    it('fails without a capture when updates are off', async () => {
      info.config.updateSnapshots = 'none';
      const shown = fakePage(GREY);
      const result = await toMatchPerceptually.call(matcherState(), shown.page, 'shot');
      expect(result.pass).toBe(false);
      expect(result.message()).toBe(
        `toMatchPerceptually\n\nA baseline doesn't exist at ${baseline}.`,
      );
      expect(shown.options).toEqual([]);
    });
  });

  it('rewrites a changed baseline when updating changed ones', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    saveBaseline(GREY);
    info.config.updateSnapshots = 'changed';
    const result = await toMatchPerceptually.call(matcherState(), fakePage(RED).page, 'shot');
    expect(result.pass).toBe(true);
    expect(readFileSync(baseline)).toEqual(RED);
    expect(log).toHaveBeenCalledOnce();
  });

  describe('with .not', () => {
    it('passes without a baseline, and writes none', async () => {
      info.config.updateSnapshots = 'all';
      const shown = fakePage(GREY);
      const result = await toMatchPerceptually.call(matcherState(true), shown.page, 'shot');
      expect(result.pass).toBe(true);
      expect(result.message()).toBe(`toMatchPerceptually not\n\nNo baseline at ${baseline}.`);
      expect(existsSync(baseline)).toBe(false);
      expect(shown.options).toEqual([]);
    });

    it('passes on a later screenshot that differs from the one before and from the baseline', async () => {
      saveBaseline(GREY);
      const shown = fakePage(GREY, GREY, RED);
      const result = await toMatchPerceptually.call(matcherState(true), shown.page, 'shot', {
        timeout: 1_000,
      });
      expect(result.pass).toBe(false);
      expect(shown.options).toHaveLength(3);
    });

    it('fails once every screenshot has matched the baseline until the timeout', async () => {
      saveBaseline(GREY);
      const shown = fakePage(GREY);
      const result = await toMatchPerceptually.call(matcherState(true), shown.page, 'shot', {
        timeout: 150,
      });
      expect(result.pass).toBe(true);
      expect(result.message()).toBe(
        'toMatchPerceptually not\n\nExpected the screenshot to differ from its baseline, but ' +
          'every screenshot matched it for the whole timeout, 150 ms.',
      );
      expect(shown.options.length).toBeGreaterThan(1);
    });

    it('reports a difference, or a change of size, as no match', async () => {
      saveBaseline(GREY);
      expect(
        (await toMatchPerceptually.call(matcherState(true), fakePage(RED).page, 'shot')).pass,
      ).toBe(false);
      expect(
        (await toMatchPerceptually.call(matcherState(true), fakePage(WIDE).page, 'shot')).pass,
      ).toBe(false);
    });

    it('counts only up to the allowance, which the tolerance sets', async () => {
      saveBaseline(GREY);
      const limits: (number | undefined)[] = [];
      const counting: ImageComparator = {
        compare: (expected, _actual, limit) => {
          limits.push(limit);
          return { width: 4, height: 4, differing: 3, notes: [] };
        },
        diff: () => {
          throw new Error('not called');
        },
      };
      const result = await toMatchPerceptually.call(
        matcherState(true),
        fakePage(RED).page,
        'shot',
        {
          comparator: counting,
          maxDiffPixels: 3,
          timeout: 50,
        },
      );
      // A match within the allowance, until the timeout: later screenshots have the first's
      // bytes, so they are not compared again.
      expect(result.pass).toBe(true);
      expect(limits).toEqual([3]);
    });

    it('never writes or attaches anything, whatever the update mode', async () => {
      saveBaseline(GREY);
      info.config.updateSnapshots = 'all';
      await toMatchPerceptually.call(matcherState(true), fakePage(RED).page, 'shot');
      expect(readFileSync(baseline)).toEqual(GREY);
      expect(info.attachments).toEqual([]);
    });
  });
});
