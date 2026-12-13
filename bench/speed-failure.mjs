// What a failing assertion costs, part by part. Run with `npm run build` first, then
// `node bench/speed-failure.mjs`.
//
// toMatchPerceptually on a page that is stable but differs from its baseline (src/snapshot/match.ts):
//   1. decodes the baseline and two screenshots;
//   2. compares the first screenshot with the baseline, stopping once past the allowance, and again
//      for the verdict once the page is stable (twice the "compare, stopping" column);
//   3. compares the two screenshots, which are the same, to see that the page is stable;
//   4. paints the diff image, which compares every pixel, and encodes it as a PNG; the failure
//      message takes that comparison.
// The pauses between screenshots are left out: they are waiting, not work.
//
// The "with a separate full compare" column adds a full comparison for the message in place of the
// stable page's stopping one, as a matcher would that did not take the diff's comparison.
//
// toBePerceptuallyNear compares in full, the "compare, full" column; with .not it stops at the
// allowance, the "compare, stopping" column.

import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { PNG } from 'pngjs';
import { decodePng, PerceptualComparator } from '../dist/index.js';
// The diff image is encoded as the package encodes it; the inputs stand in for Playwright's.
import { encodePng as encodeDiff } from '../dist/image/png.js';
import { changed, scene } from './scenes.mjs';

const RUNS = 7;
const SIZES = [
  [1920, 1080],
  [3200, 2000],
];
const CHANGES = [0.1, 1];
// toMatchPerceptually's default allowance: no pixel.
const ALLOWED = 0;

const encodePng = ({ data, width, height }) => {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return PNG.sync.write(png);
};

function median(run) {
  const times = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    run();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)];
}

const ms = (value) => value.toFixed(1);

console.log(`Node ${process.version}, ${cpus()[0].model}, median of ${RUNS} runs, milliseconds\n`);
console.log(
  '| Size | Changed | 1. decode ×3 | 2. compare, stopping | 3. compare, stable | 4. diff + encode | toMatchPerceptually | with a separate full compare | compare, full |',
);
console.log('|---|---|---|---|---|---|---|---|---|');

const comparator = new PerceptualComparator();
for (const [width, height] of SIZES) {
  const baseline = scene(width, height);
  const baselinePng = encodePng(baseline);
  for (const fraction of CHANGES) {
    const shot = changed(baseline, fraction);
    const shotPng = encodePng(shot);
    const decode = median(() => {
      decodePng(baselinePng);
      decodePng(shotPng);
      decodePng(shotPng);
    });
    const stopping = median(() => comparator.compare(baseline, shot, ALLOWED));
    const stable = median(() => comparator.compare(shot, shot, ALLOWED));
    const diff = median(() => encodeDiff(comparator.diff(baseline, shot).diff));
    const full = median(() => comparator.compare(baseline, shot));
    const toMatch = decode + 2 * stopping + stable + diff;
    const separate = toMatch - stopping + full;
    console.log(
      `| ${width}×${height} | ${fraction * 100}% | ${[decode, stopping, stable, diff, toMatch, separate, full].map(ms).join(' | ')} |`,
    );
  }
}
