# Extending

Each part of the pipeline can be replaced on its own.

## Without Playwright

`@cwolf-systems/playwright-perceptual/core` has everything but the two matchers: the comparator,
`compareImages`, `deltaE2000`, the detectors, `decodePng`, `matchSnapshot` and the errors, with
their types. It never loads `@playwright/test`, so it can be used from another test runner or a
script without Playwright installed.

```ts
import { compareImages } from '@cwolf-systems/playwright-perceptual/core';
```

## Defaults for a whole suite

```ts
import { createPerceptualMatchers } from '@cwolf-systems/playwright-perceptual';

export const expect = base.extend(
  createPerceptualMatchers({ maxDeltaE: 2, maxDiffPixelRatio: 0.001 }),
);
```

Options given to an assertion override the suite's. `perceptualMatchers` is
`createPerceptualMatchers()` with none.

A `comparator` replaces the perceptual comparator, which `maxDeltaE`, `ignoreAntialiasing`,
`ignoreShifts` and `ignoreRounding` configure. Where a suite's options and an assertion's meet, the
line is:

- **Refused:** any of those four beside a `comparator`, or under a suite's `comparator`, in the
  suite's options or an assertion's. Nothing would use them. In TypeScript they don't compile: the
  options are a `ComparatorChoice`, comparison options or a comparator but not both, and the
  matchers of a suite with its own comparator take a `ComparatorOverride`, another comparator but
  no comparison options. From JavaScript they throw `InvalidOptionError` rather than being ignored.
- **Accepted:** an assertion's own `comparator` under a suite's `maxDeltaE`, or another of the four.
  That assertion is judged by its comparator alone, and the suite's values don't apply to it. A
  suite can't unset its defaults for one assertion, so refusing this would leave no way to use
  another comparator under suite defaults.

With `strict`, a comparator of your own as in [Another comparator](#another-comparator):

```ts
const tuned = base.extend(createPerceptualMatchers({ maxDeltaE: 2 }));

// Accepted: `strict` judges this assertion, and the suite's maxDeltaE is not used.
await tuned(page).toMatchPerceptually('chart', { comparator: strict });

const custom = base.extend(createPerceptualMatchers({ comparator: strict }));

// Doesn't compile: under the suite's comparator, nothing would use maxDeltaE.
await custom(page).toMatchPerceptually('chart', { maxDeltaE: 2 });
```

## Another comparator

Anything that implements `ImageComparator` can replace the built-in comparison, per assertion or
for a suite. A comparison reports the image size, how many pixels changed, and `notes`: lines that
follow the count in a failure message. `compare` may be given a `limit`, the pixels allowed, when
only the verdict is needed, as while the matcher waits for a stable screenshot; a comparator may
then stop counting once more than `limit` pixels changed and report `count: { kind: 'stopped' }`
with the pixels it had counted in `differing`, or ignore it and leave `count` out. A first
screenshot whose PNG bytes are its baseline's is a match without a call to the comparator.

```ts
import type { ImageComparator } from '@cwolf-systems/playwright-perceptual';

const strict: ImageComparator = {
  compare(expected, actual) {
    /* return { width, height, differing, notes } */
  },
  diff(expected, actual) {
    /* the same, with a `diff` image */
  },
};

await expect(page).toMatchPerceptually('chart', { comparator: strict });
```

## Other colour science

`PerceptualComparator` takes its colour difference and its two noise detectors as parts:

```ts
import { PerceptualComparator, type ColorDifference } from '@cwolf-systems/playwright-perceptual';

// CIE76: Euclidean distance in CIELAB.
const cie76: ColorDifference = (x, y) => Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);

const comparator = new PerceptualComparator({ maxDeltaE: 2.3 }, { colorDifference: cie76 });
```

The detectors, `antialiasing` and `shift`, each decide whether a changed pixel is rendering noise.
Pass your own `NoiseDetector`, `(image, other, x, y) => boolean`, or `null` to turn one off; with
both `null`, every changed pixel counts. An anti-aliasing detector is asked each way round, with
the images swapped; a shift detector once. While a shift detector is in use, pixels within one level
in every channel are set aside as rounding before either detector is asked; `ignoreRounding`
overrides that either way. A detector reads both
images through `Pixels`, whose `rgbAt(x, y)` gives a colour as `0xRRGGBB`. The built-in ones are
`isAntialiased` and the detector `createShiftDetector()` returns, so a detector can build on them:

```ts
import {
  createShiftDetector,
  PerceptualComparator,
  type NoiseDetector,
} from '@cwolf-systems/playwright-perceptual';

// Tolerate shifts everywhere except the top 40 rows, where a toolbar is pixel-aligned.
const shifted = createShiftDetector();
const shift: NoiseDetector = (image, other, x, y) => y >= 40 && shifted(image, other, x, y);

const comparator = new PerceptualComparator({}, { shift });
```

A shift detector keeps a summed-area table of the tiles it has read for each `Pixels` object, so
an image must not change while one detector judges it. Passed to a `PerceptualComparator` as its
`shift` part, one long-lived detector is fine: each comparison passes it new `Pixels` objects, and
its cache is keyed by them. Called directly, on `Pixels` that can change, make one per pair of
images.

## Other storage

`matchSnapshot` runs the whole snapshot workflow against any `SnapshotStore`; the matcher keeps
baselines on disk where Playwright does. A store reads and writes the baseline and records a run's
images; each method returns a promise, so a store can be remote. For `'expected'`, `record` is
given the baseline as the run leaves it. A screenshot source says how long the whole wait may last,
as a `Timeout`: `{ kind: 'limited', ms }` or `{ kind: 'unlimited' }`; each capture is given the
time left, in the same form.

```ts
import { matchSnapshot, PerceptualComparator } from '@cwolf-systems/playwright-perceptual';

const result = await matchSnapshot({
  source: {
    capture: (left) => page.screenshot({ timeout: left.kind === 'limited' ? left.ms : 0 }),
    timeout: { kind: 'limited', ms: 5_000 },
  },
  store: myStore,
  comparator: new PerceptualComparator(),
  tolerance: { maxDiffPixels: 0 },
  mode: 'default',
});
```
