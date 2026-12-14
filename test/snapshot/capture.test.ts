import { describe, expect, it } from 'vitest';
import { encodePng } from '../../src/image/png.js';
import { captureDifferent, captureStable, shotOf, type Judge } from '../../src/snapshot/capture.js';
import { solid } from '../helpers.js';

const shade = (v: number): Buffer => encodePng(solid(2, 2, [v, v, v, 255]));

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
function settling(changes: number, timeoutMs: number) {
  let n = 0;
  const timeouts: number[] = [];
  return {
    timeouts,
    source: {
      timeoutMs,
      capture: (timeout: number) => {
        timeouts.push(timeout);
        return Promise.resolve(shade(Math.min(n++, changes) * 10));
      },
    },
  };
}

describe('captureStable', () => {
  it('pauses between captures as Playwright does, longer each time', async () => {
    const pauses: number[] = [];
    const page = settling(6, 60_000);
    const capture = await captureStable(page.source, exact, null, (ms) => {
      pauses.push(ms);
      return Promise.resolve();
    });
    expect(capture.kind).toBe('stable');
    expect(pauses).toEqual([0, 100, 250, 500, 1000, 1000, 1000]);
  });

  it('gives each screenshot the time that remains', async () => {
    const page = settling(2, 60_000);
    await captureStable(page.source, exact, null, () => Promise.resolve());
    expect(page.timeouts).toHaveLength(4);
    for (const timeout of page.timeouts) {
      expect(timeout).toBeGreaterThan(59_000);
      expect(timeout).toBeLessThanOrEqual(60_000);
    }
  });

  it('waits as long as it takes when the timeout is infinite', async () => {
    const page = settling(20, Number.POSITIVE_INFINITY);
    const capture = await captureStable(page.source, exact, null, () => Promise.resolve());
    expect(capture).toMatchObject({ kind: 'stable', attempts: 22 });
    expect(page.timeouts.every((timeout) => timeout === Number.POSITIVE_INFINITY)).toBe(true);
  });

  it('never pauses past the deadline', async () => {
    const pauses: number[] = [];
    const page = settling(1_000, 30);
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
        timeoutMs,
        capture: (timeout: number) => {
          timeouts.push(timeout);
          if (timeout < costMs) {
            time.pass(timeout);
            return Promise.reject(new TimeoutError(`Timeout ${timeout}ms exceeded.`));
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
    const page = flickering(time, 350, 1_000);
    const capture = await captureStable(page.source, exact, null, time.wait, time.now);
    expect(capture).toMatchObject({ kind: 'unstable', attempts: 2 });
    expect(page.timeouts).toEqual([1_000, 650, 200]);
  });

  it('stops as soon as two screenshots differ at the deadline', async () => {
    const time = fakeTime();
    const page = flickering(time, 500, 1_000);
    const capture = await captureStable(page.source, exact, null, time.wait, time.now);
    expect(capture).toMatchObject({ kind: 'unstable', attempts: 2 });
    expect(page.timeouts).toEqual([1_000, 500]);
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
      timeoutMs: 1_000,
      capture: () => {
        time.pass(400);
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
        timeoutMs,
        capture: (timeout: number) => {
          timeouts.push(timeout);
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
      timeoutMs: 1_000,
      capture: (timeout: number) => {
        // Each screenshot takes 400 ms, and fails as Playwright's does with less time than that.
        if (timeout < 400) {
          time += timeout;
          return Promise.reject(Object.assign(new Error('Timeout'), { name: 'TimeoutError' }));
        }
        time += 400;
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
    const source = { timeoutMs: 1_000, capture: () => Promise.reject(new Error('page closed')) };
    await expect(captureDifferent(source, exact, baseline)).rejects.toThrow('page closed');
  });

  it("waits out the timeout on a page that holds still, with Playwright's pauses", async () => {
    const page = showing([50]);
    const found = await captureDifferent(page.source, exact, baseline, page.wait, page.now);
    expect(found).toEqual({ kind: 'unchanged', attempts: 5 });
    expect(page.timeouts).toEqual([1_000, 1_000, 900, 650, 150]);
  });
});
