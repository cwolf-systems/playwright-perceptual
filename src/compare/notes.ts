// How a comparison is put into words for a failure message: the perceptual comparator's notes,
// and the count of changed pixels that any comparison's message starts with.
import type { Comparison, PerceptualComparison } from './types.js';

const fixed = (value: number): string => value.toFixed(2);

/**
 * A comparison's findings, every one set, before its notes are written.
 * @internal
 */
export type Findings = Required<Omit<PerceptualComparison, 'notes'>>;

/**
 * Lines for a failure message after the count: ΔE00 statistics, where, and what was set aside.
 * @internal
 */
export function notes(maxDeltaE: number, findings: Findings): string[] {
  const { deltaE, rounded, antialiased, shifted, count, where } = findings;
  const over =
    count.kind === 'stopped' ? 'Over the pixels read before counting stopped' : 'Over all pixels';
  const lines = [
    `Changed means ΔE00 above ${maxDeltaE}. ${over}: median ${fixed(deltaE.median)}, p95 ${fixed(deltaE.p95)}, p99 ${fixed(deltaE.p99)}, max ${fixed(deltaE.max)}.`,
  ];
  if (where) {
    const { peak, bounds } = where;
    const right = bounds.x + bounds.width - 1;
    const bottom = bounds.y + bounds.height - 1;
    lines.push(
      `Largest counted change: ΔE00 ${fixed(peak.deltaE)} at x ${peak.x}, y ${peak.y}. ` +
        `Counted pixels lie within x ${bounds.x}–${right}, y ${bounds.y}–${bottom}.`,
    );
  }
  if (rounded > 0) {
    lines.push(`${rounded} pixels within one level in every channel were not counted.`);
  }
  if (antialiased > 0) lines.push(`${antialiased} anti-aliased pixels were not counted.`);
  if (shifted > 0) lines.push(`${shifted} pixels shifted by less than a pixel were not counted.`);
  return lines;
}

/** `part` as a share of `whole`; an image with no pixels has none changed. */
const percent = (part: number, whole: number): string =>
  `${(whole === 0 ? 0 : (part / whole) * 100).toFixed(2)}%`;

/**
 * How a comparison came out, for failure messages.
 * @internal
 */
export function describeComparison(comparison: Comparison): string {
  const { width, height, differing, count, notes: lines } = comparison;
  // A count that stopped is a lower bound: at least `differing`, more than `differing - 1`.
  const stopped = count?.kind === 'stopped';
  const counted = stopped ? differing - 1 : differing;
  const share = percent(counted, width * height);
  const line = stopped
    ? `More than ${counted} pixels (over ${share} of the image) changed; counting stopped there.`
    : `${counted} pixels (${share} of the image) changed.`;
  return [line, ...lines].join('\n');
}

/** @internal */
export const describeSize = (
  expected: { width: number; height: number },
  actual: { width: number; height: number },
): string =>
  `Expected an image ${expected.width}×${expected.height}, got ${actual.width}×${actual.height}.`;
