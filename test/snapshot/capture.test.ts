import { describe, expect, it } from 'vitest';
import { encodePng } from '../../src/image/png.js';
import { captureDifferent, captureStable, shotOf, type Judge } from '../../src/snapshot/capture.js';
import type { Timeout } from '../../src/snapshot/types.js';
import { limited, msOf, solid } from '../helpers.js';

const shade = (v: number): Buffer => encodePng(solid(2, 2, [v, v, v, 255]));

/**
 * Playwright's waits before each screenshot in `expectScreenshot` (1.60): the first is taken at
 * once, and the last wait repeats. Kept apart from the code's own list, which these tests check.
 */
const PLAYWRIGHT_WAITS = [0, 100, 250, 500, 1000];

/** The waits before each of the first `n` screenshots. */
const waitsBefore = (n: number): number[] =>
  Array.from({ length: n }, (_, i) => PLAYWRIGHT_WAITS[Math.min(i, PLAYWRIGHT_WAITS.length - 1)]!);

/** When each of the first `n` screenshots starts, on a clock that moves only by waits. */
const startsOf = (n: number): number[] =>
  waitsBefore(n).map((_, i, waits) => waits.slice(0, i + 1).reduce((sum, wait) => sum + wait, 0));

/** Agrees when the two images are byte for byte the same. */
const exact: Judge = (expected, actual) => {
  const agrees = Buffer.from(expected.data).equals(Buffer.from(actual.data));
  return {
    kind: 'compared',
    agrees,
    comparison: { width: 2, height: 2, differing: agrees ? 0 : 4, notes: [] },
  };
};

/** A page that changes `changes` times, then holds still, recording each capture's timeout. */
function settling(changes: number, timeout: Timeout) {
  let n = 0;
  const timeouts: number[] = [];
  return {
    timeouts,
    source: {
      timeout,
      capture: (timeout: Timeout) => {
        timeouts.push(msOf(timeout));
        return Promise.resolve(shade(Math.min(n++, changes) * 10));
      },
    },
  };
}

describe('captureStable', () => {
  it('pauses between captures as Playwright does, longer each time', async () => {
    const pauses: number[] = [];
    const page = settling(6, limited(60_000));
    const capture = await captureStable(page.source, exact, null, (ms) => {
      pauses.push(ms);
      return Promise.resolve();
    });
    expect(capture.kind).toBe('stable');
    // Eight screenshots: the pauses are the waits before the last seven.
    expect(pauses).toEqual(waitsBefore(8).slice(1));
  });

  it('gives each screenshot the time that remains', async () => {
    const page = settling(2, limited(60_000));
    await captureStable(page.source, exact, null, () => Promise.resolve());
    expect(page.timeouts).toHaveLength(4);
    for (const timeout of page.timeouts) {
      expect(timeout).toBeGreaterThan(59_000);
      expect(timeout).toBeLessThanOrEqual(60_000);
    }
  });

  it('waits as long as it takes with no time limit', async () => {
    const page = settling(20, { kind: 'unlimited' });
    const capture = await captureStable(page.source, exact, null, () => Promise.resolve());
    expect(capture).toMatchObject({ kind: 'stable', attempts: 22 });
    expect(page.timeouts.every((timeout) => timeout === Number.POSITIVE_INFINITY)).toBe(true);
  });

  it('never pauses past the deadline', async () => {
    const pauses: number[] = [];
    const page = settling(1_000, limited(30));
    const capture = await captureStable(page.source, exact, null, (ms) => {
      pauses.push(ms);
      return new Promise((resolve) => setTimeout(resolve, ms));
    });
    expect(capture.kind).toBe('unstable');
    expect(Math.max(...pauses)).toBeLessThanOrEqual(30);
  });
});

describe('captureStable at the deadline', () => {
  /** A clock that moves only when told: by each wait, and by each screenshot's own time. */
  function fakeTime() {
    let time = 0;
    return {
      now: () => time,
      wait: (ms: number) => {
        time += ms;
        return Promise.resolve();
      },
      pass: (ms: number) => {
        time += ms;
      },
    };
  }

  class TimeoutError extends Error {
    override name = 'TimeoutError';
  }

  /** A page that changes on every screenshot, each taking `costMs`, which times out as Playwright does. */
  function flickering(time: ReturnType<typeof fakeTime>, costMs: number, timeoutMs: number) {
    let n = 0;
    const timeouts: number[] = [];
    return {
      timeouts,
      source: {
        timeout: limited(timeoutMs),
        capture: (timeout: Timeout) => {
          const ms = msOf(timeout);
          timeouts.push(ms);
          if (ms < costMs) {
            time.pass(ms);
            return Promise.reject(new TimeoutError(`Timeout ${ms}ms exceeded.`));
          }
          time.pass(costMs);
          return Promise.resolve(shade((n++ % 2) * 10));
        },
      },
    };
  }

  it('never starts a screenshot with no time left', async () => {
    const time = fakeTime();
    const page = flickering(time, 0, 1_000);
    const capture = await captureStable(page.source, exact, null, time.wait, time.now);
    expect(capture.kind).toBe('unstable');
    expect(page.timeouts.every((timeout) => timeout > 0)).toBe(true);
  });

  it('reports the last two screenshots when one runs out of time at the deadline', async () => {
    const time = fakeTime();
    // Screenshots at 0 and 400 ms, each taking 300; the third, at 950 ms, has 50 ms left.
    const page = flickering(time, 300, 1_000);
    const capture = await captureStable(page.source, exact, null, time.wait, time.now);
    expect(capture).toMatchObject({ kind: 'unstable', attempts: 2 });
    expect(page.timeouts).toEqual([1_000, 600, 50]);
  });

  it('stops as soon as two screenshots differ at the deadline', async () => {
    const time = fakeTime();
    // Screenshots at 0 and 550 ms, each taking 450: the second ends at the deadline.
    const page = flickering(time, 450, 1_000);
    const capture = await captureStable(page.source, exact, null, time.wait, time.now);
    expect(capture).toMatchObject({ kind: 'unstable', attempts: 2 });
    expect(page.timeouts).toEqual([1_000, 450]);
  });

  it('lets a timeout through when there are not yet two screenshots to show', async () => {
    const time = fakeTime();
    const page = flickering(time, 600, 1_000);
    await expect(captureStable(page.source, exact, null, time.wait, time.now)).rejects.toThrow(
      TimeoutError,
    );
  });

  it('lets any other error through, even at the deadline', async () => {
    const time = fakeTime();
    let n = 0;
    let failure: unknown = new Error('Page closed');
    const source = {
      timeout: limited(1_000),
      capture: () => {
        // Screenshots at 0, 400 and 950 ms; the third ends past the deadline.
        time.pass(300);
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- as a page script can
        return n++ < 2 ? Promise.resolve(shade(n * 10)) : Promise.reject(failure);
      },
    };
    await expect(captureStable(source, exact, null, time.wait, time.now)).rejects.toThrow(
      'Page closed',
    );
    // Rejected with something other than an Error, as a script can.
    failure = 'closed';
    n = 0;
    await expect(captureStable(source, exact, null, time.wait, time.now)).rejects.toBe('closed');
  });
});

describe('captureDifferent', () => {
  /** A page showing `levels` in turn, then the last one, on a clock that moves only by waits. */
  function showing(levels: readonly number[], timeoutMs = 1_000) {
    let time = 0;
    let n = 0;
    const timeouts: number[] = [];
    return {
      timeouts,
      now: () => time,
      wait: (ms: number) => {
        time += ms;
        return Promise.resolve();
      },
      source: {
        timeout: limited(timeoutMs),
        capture: (timeout: Timeout) => {
          timeouts.push(msOf(timeout));
          return Promise.resolve(shade(levels[Math.min(n++, levels.length - 1)]!));
        },
      },
    };
  }

  const baseline = shotOf(shade(50), 'baseline');

  /** Agrees when the two images' first channels are within 10 levels. */
  const nearby: Judge = (expected, actual) => {
    const agrees = Math.abs(expected.data[0]! - actual.data[0]!) <= 10;
    return {
      kind: 'compared',
      agrees,
      comparison: { width: 2, height: 2, differing: agrees ? 0 : 4, notes: [] },
    };
  };

  it('stops at a first screenshot that differs from the baseline', async () => {
    const page = showing([90]);
    const found = await captureDifferent(page.source, exact, baseline, page.wait, page.now);
    expect(found).toEqual({ kind: 'differs', attempts: 1 });
    expect(page.timeouts).toEqual([1_000]);
  });

  it('keeps capturing while the screenshots match, and stops at the first that changes', async () => {
    const page = showing([50, 50, 90]);
    const found = await captureDifferent(page.source, exact, baseline, page.wait, page.now);
    expect(found).toEqual({ kind: 'differs', attempts: 3 });
  });

  it('reports a change that still matches the baseline as a match', async () => {
    // 42 and 58 each match 50, but not each other: the page changed, and still matches.
    const page = showing([42, 58]);
    const found = await captureDifferent(page.source, nearby, baseline, page.wait, page.now);
    expect(found).toEqual({ kind: 'matches', attempts: 2 });
  });

  it('ends as unchanged when a screenshot runs out of time at the deadline', async () => {
    let time = 0;
    const source = {
      timeout: limited(1_000),
      capture: (timeout: Timeout) => {
        // Each screenshot takes 300 ms, and fails as Playwright's does with less time than that: the
        // third, at 950 ms, has 50 ms left.
        const ms = msOf(timeout);
        if (ms < 300) {
          time += ms;
          return Promise.reject(Object.assign(new Error('Timeout'), { name: 'TimeoutError' }));
        }
        time += 300;
        return Promise.resolve(shade(50));
      },
    };
    const wait = (ms: number) => {
      time += ms;
      return Promise.resolve();
    };
    const found = await captureDifferent(source, exact, baseline, wait, () => time);
    expect(found).toEqual({ kind: 'unchanged', attempts: 2 });
  });

  it('lets an error in the first screenshot through', async () => {
    const source = {
      timeout: limited(1_000),
      capture: () => Promise.reject(new Error('page closed')),
    };
    await expect(captureDifferent(source, exact, baseline)).rejects.toThrow('page closed');
  });

  it("waits out the timeout on a page that holds still, with Playwright's pauses", async () => {
    const page = showing([50]);
    const found = await captureDifferent(page.source, exact, baseline, page.wait, page.now);
    // Playwright's screenshots that start within the second, each given the time left.
    const starts = startsOf(10).filter((start) => start < 1_000);
    expect(found).toEqual({ kind: 'unchanged', attempts: starts.length });
    expect(page.timeouts).toEqual(starts.map((start) => 1_000 - start));
  });
});
