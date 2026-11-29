// Times two builds of the comparator against each other in one process, run by run in turn, so
// that a busy machine slows both alike. For a change whose cost is small against the noise of a
// single `npm run bench`.
//
//   npx tsc -p tsconfig.build.json --outDir bench/data/ab/before    # at the earlier commit
//   npx tsc -p tsconfig.build.json --outDir bench/data/ab/after     # at the later one
//   node bench/speed-ab.mjs bench/data/ab/before bench/data/ab/after
//
// Prints the median of each build's runs and their ratio, for bench/speed.mjs's images.

import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { changed, scene } from './scenes.mjs';

const RUNS = 15;
const WARM_UP = 3;
const CASES = [
  [1280, 720, 0.1],
  [1280, 720, 1],
  [1920, 1080, 0.01],
  [1920, 1080, 0.1],
  [1920, 1080, 1],
];

const [beforeDir, afterDir] = process.argv.slice(2);
if (!beforeDir || !afterDir) {
  console.error('Usage: speed-ab.mjs <before build> <after build>');
  process.exit(2);
}
const load = async (dir) =>
  (await import(pathToFileURL(resolve(dir, 'index.js')).href)).PerceptualComparator;
const builds = { before: await load(beforeDir), after: await load(afterDir) };

const median = (times) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];

console.log(
  `Node ${process.version}, ${cpus()[0].model}, ${RUNS} runs of each in turn, median ms\n`,
);
console.log('| Size | Changed | before | after | after / before |');
console.log('|---|---|---|---|---|');
for (const [width, height, fraction] of CASES) {
  const expected = scene(width, height);
  const actual = changed(expected, fraction);
  const comparators = { before: new builds.before(), after: new builds.after() };
  for (const comparator of Object.values(comparators)) {
    for (let i = 0; i < WARM_UP; i++) comparator.compare(expected, actual);
  }
  const times = { before: [], after: [] };
  for (let i = 0; i < RUNS; i++) {
    // Alternate which goes first, so neither always runs on a cache the other just warmed.
    for (const name of i % 2 ? ['after', 'before'] : ['before', 'after']) {
      const start = performance.now();
      comparators[name].compare(expected, actual);
      times[name].push(performance.now() - start);
    }
  }
  const before = median(times.before);
  const after = median(times.after);
  console.log(
    `| ${width}×${height} | ${fraction * 100}% | ${before.toFixed(1)} | ${after.toFixed(1)} | ${(after / before).toFixed(3)} |`,
  );
}
