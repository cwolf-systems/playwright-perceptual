import { describe, expect, it } from 'vitest';
import { PerceptualComparator } from '../../src/compare/comparator.js';
import type { ImageComparator } from '../../src/compare/types.js';
import { encodePng } from '../../src/image/png.js';
import { expectDifference } from '../../src/snapshot/match.js';
import type { Timeout, Tolerance } from '../../src/snapshot/types.js';
import { limited, MemoryStore, msOf, solid } from '../helpers.js';

const GREY = encodePng(solid(4, 4, [128, 128, 128, 255]));
const RED = encodePng(solid(4, 4, [200, 40, 40, 255]));
const WIDE = encodePng(solid(6, 4, [128, 128, 128, 255]));

/** One screenshot source, recording the timeout of each capture. */
function shows(shot: Buffer, timeoutMs = 1_000) {
  const timeouts: number[] = [];
  return {
    timeouts,
    source: {
      timeout: limited(timeoutMs),
      capture: (timeout: Timeout) => {
        timeouts.push(msOf(timeout));
        return Promise.resolve(shot);
      },
    },
  };
}

function differ(store: MemoryStore, shot: Buffer, tolerance: Tolerance = {}) {
  const page = shows(shot);
  return expectDifference({
    source: page.source,
    store,
    comparator: new PerceptualComparator(),
    tolerance,
  });
}

describe('expectDifference', () => {
  it('finds no difference without a baseline, and takes no screenshot', async () => {
    const page = shows(RED);
    const store = new MemoryStore();
    const result = await expectDifference({
      source: page.source,
      store,
      comparator: new PerceptualComparator(),
      tolerance: {},
    });
    expect(result).toEqual({ differs: false, message: 'No baseline at memory://baseline.png.' });
    expect(page.timeouts).toEqual([]);
    expect(store.baseline).toBeNull();
  });

  it('reports a match when every screenshot matches until the timeout', async () => {
    const page = shows(GREY, 120);
    // A clock that moves only by the pauses, so the schedule is exact under any load.
    let time = 0;
    const wait = (ms: number): Promise<void> => {
      time += ms;
      return Promise.resolve();
    };
    const result = await expectDifference(
      {
        source: page.source,
        store: new MemoryStore(GREY),
        comparator: new PerceptualComparator(),
        tolerance: {},
      },
      wait,
      () => time,
    );
    expect(result).toEqual({
      differs: false,
      message:
        'Expected the screenshot to differ from its baseline, but every screenshot matched it ' +
        'for the whole timeout, 120 ms.',
    });
    // Screenshots at 0 and 100 ms; the next pause ends at the deadline.
    expect(page.timeouts).toEqual([120, 20]);
  });

  it('reports a page that changes and still matches its baseline as a match', async () => {
    // Changed when the first channels are more than 10 levels apart: 42 and 58 each match 50,
    // but not each other.
    const nearby: ImageComparator = {
      compare: (expected, actual) => ({
        width: 4,
        height: 4,
        differing: Math.abs(expected.data[0]! - actual.data[0]!) > 10 ? 16 : 0,
        notes: [],
      }),
      diff: () => {
        throw new Error('not called');
      },
    };
    const level = (v: number): Buffer => encodePng(solid(4, 4, [v, v, v, 255]));
    const shots = [level(42), level(58)];
    const result = await expectDifference({
      source: {
        timeout: limited(1_000),
        capture: () => Promise.resolve(shots.shift() ?? level(58)),
      },
      store: new MemoryStore(level(50)),
      comparator: nearby,
      tolerance: {},
    });
    expect(result).toEqual({
      differs: false,
      message:
        'Expected the screenshot to differ from its baseline, but after the page changed it ' +
        'matched again.',
    });
  });

  it('finds a visible change, or a change of size, and records nothing', async () => {
    const store = new MemoryStore(GREY);
    expect((await differ(store, RED)).differs).toBe(true);
    expect((await differ(store, WIDE)).differs).toBe(true);
    expect(store.baseline).toEqual(GREY);
    expect(store.recorded).toEqual([]);
  });

  it('takes changes within the tolerance as no difference', async () => {
    expect((await differ(new MemoryStore(GREY), RED, { maxDiffPixels: 16 })).differs).toBe(false);
    expect((await differ(new MemoryStore(GREY), RED, { maxDiffPixels: 15 })).differs).toBe(true);
  });
});
