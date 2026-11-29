// How long a comparison takes, against pixelmatch (Playwright's default comparator) and
// looks-same, on screenshot-sized images. Run with `npm run bench`; it builds first.
//
// Playwright's own experimental ssim-cie94 comparator is not exported, so it is not measured.

import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import looksSame from 'looks-same';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { decodePng, PerceptualComparator } from '../dist/index.js';
import { changed, scene } from './scenes.mjs';

const encodePng = ({ data, width, height }) => {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return PNG.sync.write(png);
};

const SIZES = [
  [1280, 720],
  [1920, 1080],
  [3200, 2000],
];

/** Share of the image covered by a visible change, as one block. */
const CHANGES = [0, 0.01, 0.1, 1];

const RUNS = 7;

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

const ms = (value) => value.toFixed(1).padStart(8);

console.log(`Node ${process.version}, ${cpus()[0].model}, median of ${RUNS} runs, milliseconds\n`);
console.log(
  '| Size | Changed | PNG decode ×2 | perceptual | perceptual + diff | pixelmatch | looks-same (incl. decode) |',
);
console.log('|---|---|---|---|---|---|---|');

const comparator = new PerceptualComparator();

for (const [width, height] of SIZES) {
  const expected = scene(width, height);
  const expectedPng = encodePng(expected);
  for (const fraction of CHANGES) {
    const actual = changed(expected, fraction);
    const actualPng = encodePng(actual);
    const decode = await median(() => {
      decodePng(expectedPng);
      decodePng(actualPng);
    });
    const perceptual = await median(() => comparator.compare(expected, actual));
    const withDiff = await median(() => comparator.diff(expected, actual));
    const pixelmatchTime = await median(() =>
      pixelmatch(expected.data, actual.data, null, width, height, { threshold: 0.1 }),
    );
    const looksSameTime = await median(() =>
      looksSame(expectedPng, actualPng, { tolerance: 2.3, ignoreAntialiasing: true }),
    );
    console.log(
      `| ${width}×${height} | ${String(fraction * 100).padStart(3)}% | ${ms(decode)} | ${ms(perceptual)} | ${ms(withDiff)} | ${ms(pixelmatchTime)} | ${ms(looksSameTime)} |`,
    );
  }
}
