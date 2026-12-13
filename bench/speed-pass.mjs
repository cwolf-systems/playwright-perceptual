// What a passing toMatchPerceptually costs, through the snapshot workflow with the baseline held
// in memory. Run with `npm run build` first, then `node bench/speed-pass.mjs`.
//
// Two cases of a page that matches its baseline on the first screenshot:
// - the screenshot's PNG bytes are the baseline's, as when the same browser renders the same page;
// - the pixels are the same but the bytes are not, as when another encoder wrote the baseline.
// No pause is taken: a matching first screenshot ends the wait.

import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { PNG } from 'pngjs';
import { matchSnapshot, PerceptualComparator } from '../dist/index.js';
import { scene } from './scenes.mjs';

const RUNS = 7;
const SIZES = [
  [1280, 720],
  [1920, 1080],
  [3200, 2000],
];

// pngjs reads a synchronous write's options from PNG.sync.write, not from the PNG.
const encode = ({ data, width, height }, options) => {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return PNG.sync.write(png, options);
};

async function median(run) {
  const times = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await run();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)];
}

/** One passing assertion: the baseline in memory, one screenshot. */
function pass(baseline, shot, comparator) {
  return matchSnapshot({
    source: { capture: () => Promise.resolve(shot), timeoutMs: 5_000 },
    store: {
      location: 'memory',
      readBaseline: () => baseline,
      writeBaseline: () => undefined,
      record: () => Promise.resolve(),
    },
    comparator,
    tolerance: {},
    mode: 'none',
  }).then((result) => {
    if (!result.pass) throw new Error(`Expected a pass: ${result.message}`);
  });
}

const ms = (value) => value.toFixed(1);

console.log(`Node ${process.version}, ${cpus()[0].model}, median of ${RUNS} runs, milliseconds\n`);
console.log('| Size | Same bytes | Same pixels, other bytes |');
console.log('|---|---|---|');

const comparator = new PerceptualComparator();
for (const [width, height] of SIZES) {
  const image = scene(width, height);
  // Default filtering, as Playwright's screenshots and pngjs's defaults give, and one other.
  const baseline = encode(image);
  const reencoded = encode(image, { filterType: 1 });
  if (reencoded.equals(baseline)) throw new Error('The re-encoded PNG should differ in its bytes');
  const same = await median(() => pass(baseline, Buffer.from(baseline), comparator));
  const other = await median(() => pass(baseline, reencoded, comparator));
  console.log(`| ${width}×${height} | ${ms(same)} | ${ms(other)} |`);
}
