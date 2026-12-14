import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { PerceptualComparator } from '../../src/compare/comparator.js';
import { InvalidOptionError, PngDecodeError } from '../../src/errors.js';
import { encodePng } from '../../src/image/png.js';
import { matchSnapshot } from '../../src/snapshot/match.js';
import type { ScreenshotSource } from '../../src/snapshot/ports.js';
import type { Tolerance, UpdateMode } from '../../src/snapshot/types.js';
import { limited, MemoryStore, solid } from '../helpers.js';

const GREY = encodePng(solid(4, 4, [128, 128, 128, 255]));
const RED = encodePng(solid(4, 4, [200, 40, 40, 255]));
const WIDE = encodePng(solid(6, 4, [128, 128, 128, 255]));

/** Screenshots in order, repeating the last. */
function screens(...shots: Buffer[]) {
  let i = 0;
  return {
    capture: () => Promise.resolve(shots[Math.min(i++, shots.length - 1)]!),
    timeout: limited(1_000),
  };
}

function run(store: MemoryStore, mode: UpdateMode, shots: Buffer[], tolerance: Tolerance = {}) {
  return matchSnapshot({
    source: screens(...shots),
    store,
    comparator: new PerceptualComparator(),
    tolerance,
    mode,
  });
}

/** The default comparator, counting how often it paints a diff image. */
class CountingComparator extends PerceptualComparator {
  diffs = 0;

  override diff(...images: Parameters<PerceptualComparator['diff']>) {
    this.diffs++;
    return super.diff(...images);
  }
}

describe('matchSnapshot', () => {
  it.each([
    ['the old timeoutMs', { timeoutMs: 1_000 }],
    ['a negative limit', { timeout: { kind: 'limited', ms: -1 } }],
    ['a limit that is not a number', { timeout: { kind: 'limited', ms: Number.NaN } }],
    ['an unknown kind', { timeout: { kind: 'forever' } }],
  ])('refuses a source with %s, as JavaScript can pass it', async (_title, timing) => {
    const source = {
      capture: () => Promise.resolve(GREY),
      ...timing,
    } as unknown as ScreenshotSource;
    await expect(
      matchSnapshot({
        source,
        store: new MemoryStore(GREY),
        comparator: new PerceptualComparator(),
        tolerance: {},
        mode: 'none',
      }),
    ).rejects.toThrow(InvalidOptionError);
  });

  it('writes a missing baseline and fails, and says so', async () => {
    const store = new MemoryStore();
    const result = await run(store, 'default', [GREY]);
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/didn't exist at memory:\/\/baseline\.png/);
    expect(store.baseline).toEqual(GREY);
    expect(store.recorded).toEqual(['expected', 'actual']);
  });

  it('writes a missing baseline and passes when only missing baselines are asked for', async () => {
    const store = new MemoryStore();
    const result = await run(store, 'missing', [GREY]);
    expect(result).toMatchObject({ pass: true, wroteBaseline: true });
    expect(result.message).toBe('Updated memory://baseline.png.');
    expect(store.baseline).toEqual(GREY);
    expect(store.recorded).toEqual(['expected', 'actual']);
  });

  it("doesn't capture at all when there is no baseline and updates are off", async () => {
    const store = new MemoryStore();
    let captured = 0;
    const result = await matchSnapshot({
      source: { capture: () => Promise.resolve((captured++, GREY)), timeout: limited(1_000) },
      store,
      comparator: new PerceptualComparator(),
      tolerance: {},
      mode: 'none',
    });
    expect(result.pass).toBe(false);
    expect(captured).toBe(0);
  });

  it('passes a matching screenshot on the first capture, recording nothing', async () => {
    const store = new MemoryStore(GREY);
    const result = await run(store, 'default', [GREY]);
    expect(result).toMatchObject({ pass: true, wroteBaseline: false });
    expect(result.log).toContain('matched after 1 screenshot');
    expect(store.recorded).toEqual([]);
  });

  it('fails a visible change with the ΔE distribution, and attaches a diff', async () => {
    const store = new MemoryStore(GREY);
    const result = await run(store, 'default', [RED]);
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(/16 pixels \(100\.00% of the image\) changed\./);
    expect(result.message).toMatch(/median \d+\.\d\d, p95/);
    expect(store.recorded).toEqual(['expected', 'actual', 'diff']);
    expect(store.baseline).toEqual(GREY);
  });

  it('rewrites a changed baseline when updating', async () => {
    const store = new MemoryStore(GREY);
    const result = await run(store, 'changed', [RED]);
    expect(result).toMatchObject({
      pass: true,
      wroteBaseline: true,
      message: 'Updated memory://baseline.png.',
    });
    expect(store.baseline).toEqual(RED);
  });

  it('waits for the page to settle before comparing', async () => {
    const result = await run(new MemoryStore(GREY), 'default', [RED, GREY, GREY]);
    expect(result.pass).toBe(true);
    expect(result.log).toContain('stable after 3 screenshots');
  });

  it('allows the given number of changed pixels', async () => {
    const speck = solid(4, 4, [128, 128, 128, 255]);
    speck.data.set([255, 0, 0, 255], 0);
    const shot = encodePng(speck);
    expect((await run(new MemoryStore(GREY), 'default', [shot])).pass).toBe(false);
    expect((await run(new MemoryStore(GREY), 'default', [shot], { maxDiffPixels: 1 })).pass).toBe(
      true,
    );
  });

  it('fails when screenshots never settle, showing the last two differ', async () => {
    let n = 0;
    const result = await matchSnapshot({
      source: { capture: () => Promise.resolve(n++ % 2 === 0 ? RED : GREY), timeout: limited(20) },
      store: new MemoryStore(GREY),
      comparator: new PerceptualComparator(),
      tolerance: {},
      mode: 'default',
    });
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(
      /kept changing for 20 ms\.\nThe last two:\n16 pixels \(100\.00% of the image\) changed\./,
    );
  });

  it('judges each pair of screenshots once, even when they never settle', async () => {
    let n = 0;
    let compares = 0;
    const comparator = new (class extends PerceptualComparator {
      override compare(...images: Parameters<PerceptualComparator['compare']>) {
        compares++;
        return super.compare(...images);
      }
    })();
    const result = await matchSnapshot({
      source: { capture: () => Promise.resolve(n++ % 2 === 0 ? RED : GREY), timeout: limited(20) },
      store: new MemoryStore(GREY),
      comparator,
      tolerance: {},
      mode: 'default',
    });
    // The first screenshot against the baseline, then each against the one before.
    expect(result.log).toContain(`unstable after ${n} screenshots`);
    expect(compares).toBe(n);
  });

  it('stops counting past the allowance, and reports the full count from the diff', async () => {
    const limits: (number | undefined)[] = [];
    const comparator = new (class extends PerceptualComparator {
      override compare(...[expected, actual, limit]: Parameters<PerceptualComparator['compare']>) {
        limits.push(limit);
        return super.compare(expected, actual, limit);
      }
    })();
    const result = await matchSnapshot({
      source: screens(RED),
      store: new MemoryStore(GREY),
      comparator,
      tolerance: { maxDiffPixels: 2 },
      mode: 'default',
    });
    // The first capture against the baseline, the second against the first, then the verdict:
    // none compares in full, since the message takes the diff's comparison.
    expect(limits).toEqual([2, 2, 2]);
    expect(result.message).toMatch(/^16 pixels \(100\.00% of the image\) changed\./);
  });

  it('reports a change of size instead of comparing', async () => {
    const store = new MemoryStore(WIDE);
    const result = await run(store, 'default', [GREY]);
    expect(result).toMatchObject({ pass: false, message: 'Expected an image 6×4, got 4×4.' });
    expect(store.recorded).toEqual(['expected', 'actual']);
  });

  it('paints a diff image only for a failure that attaches one', async () => {
    const passing = new CountingComparator();
    await matchSnapshot({
      source: screens(RED, GREY, GREY),
      store: new MemoryStore(GREY),
      comparator: passing,
      tolerance: {},
      mode: 'default',
    });
    expect(passing.diffs).toBe(0);

    const failing = new CountingComparator();
    const store = new MemoryStore(GREY);
    await matchSnapshot({
      source: screens(RED, GREY, RED, RED),
      store,
      comparator: failing,
      tolerance: {},
      mode: 'default',
    });
    expect(failing.diffs).toBe(1);
    expect(store.recorded).toContain('diff');
  });

  it('replaces even a matching baseline when updating everything', async () => {
    const store = new MemoryStore(GREY);
    const result = await run(store, 'all', [RED, RED]);
    expect(result).toMatchObject({ pass: true, wroteBaseline: true });
    expect(store.baseline).toEqual(RED);
  });

  it('decodes neither image when the screenshot is byte for byte its baseline', async () => {
    // Bytes that aren't a PNG: decoding either would throw.
    const bytes = Buffer.from('not a png');
    const result = await run(new MemoryStore(bytes), 'default', [Buffer.from(bytes)]);
    expect(result).toMatchObject({ pass: true, message: 'The screenshot matches its baseline.' });
  });

  it('matches a screenshot byte for byte its baseline without decoding or comparing', async () => {
    let compares = 0;
    const comparator = new PerceptualComparator();
    const compare = comparator.compare.bind(comparator);
    comparator.compare = (...images) => {
      compares++;
      return compare(...images);
    };
    const result = await matchSnapshot({
      source: screens(Buffer.from(GREY)),
      store: new MemoryStore(GREY),
      comparator,
      tolerance: {},
      mode: 'default',
    });
    expect(result).toMatchObject({ pass: true, message: 'The screenshot matches its baseline.' });
    expect(compares).toBe(0);
  });

  it('compares a screenshot with the same pixels in other bytes', async () => {
    const png = new PNG({ width: 4, height: 4 });
    png.data = Buffer.from(solid(4, 4, [128, 128, 128, 255]).data);
    const reencoded = PNG.sync.write(png, { filterType: 1 });
    expect(reencoded.equals(GREY)).toBe(false);
    let compares = 0;
    const comparator = new PerceptualComparator();
    const compare = comparator.compare.bind(comparator);
    comparator.compare = (...images) => {
      compares++;
      return compare(...images);
    };
    const result = await matchSnapshot({
      source: screens(reencoded),
      store: new MemoryStore(GREY),
      comparator,
      tolerance: {},
      mode: 'default',
    });
    expect(result.pass).toBe(true);
    expect(compares).toBe(1);
  });

  it('reports an unreadable baseline once a screenshot is compared with it', async () => {
    await expect(run(new MemoryStore(Buffer.from('not a png')), 'default', [GREY])).rejects.toThrow(
      PngDecodeError,
    );
  });

  it('replaces an unreadable baseline when updating everything, without reading it', async () => {
    const store = new MemoryStore(Buffer.from('not a png'));
    const result = await run(store, 'all', [RED, RED]);
    expect(result).toMatchObject({ pass: true, wroteBaseline: true });
    expect(store.baseline).toEqual(RED);
  });

  it('fails when screenshots keep changing size, with nothing to diff', async () => {
    let n = 0;
    const store = new MemoryStore(GREY);
    const result = await matchSnapshot({
      source: { capture: () => Promise.resolve(n++ % 2 === 0 ? WIDE : GREY), timeout: limited(20) },
      store,
      comparator: new PerceptualComparator(),
      tolerance: {},
      mode: 'default',
    });
    expect(result.message).toBe('Screenshots kept changing for 20 ms.');
    expect(store.recorded).toEqual(['actual']);
  });
});
