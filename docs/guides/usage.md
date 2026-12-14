# Using the matchers

Register the matchers once, then use them like Playwright's own.

```ts
import { expect as base, test } from '@playwright/test';
import { perceptualMatchers } from '@cwolf-systems/playwright-perceptual';

export const expect = base.extend(perceptualMatchers);
```

## Screenshots: `toMatchPerceptually`

```ts
await expect(page).toMatchPerceptually('dashboard');
await expect(page.locator('canvas')).toMatchPerceptually('map', { maxDiffPixelRatio: 0.001 });
```

It behaves like `toHaveScreenshot`:

- Baselines live where Playwright keeps screenshot baselines (`snapshotPathTemplate`, per
  project and platform by default).
- Screenshots are retaken until two in a row agree, or until the timeout. A first
  screenshot that already matches the baseline is accepted at once.
- Update modes follow `--update-snapshots`: a missing baseline is written and the test fails
  (`default`, the default), or passes (`missing`, `changed`, `all`); `changed` rewrites baselines
  that differ; `all` rewrites every one; `none` writes nothing. Before Playwright 1.64, which added
  `default`, `missing` was the default and failed; the matcher follows the installed version.
- Failures attach `<name>-expected`, `-actual` and `-diff` images, which the HTML report shows
  as an image diff, and the message gives the changed pixels, the ΔE00 distribution, where the
  largest counted change is and the box the counted pixels lie in. In the diff image, changes are
  red, anti-aliasing yellow, sub-pixel shifts blue and rounding pale blue. `compareImages` returns
  the same as `where.peak` and `where.bounds`, with pixels counted from 0 at the top left and
  ranges that include both ends.
- `.not` passes when the screenshot differs from its baseline, as Playwright's
  `.not.toHaveScreenshot` decides it: a first screenshot that differs passes at once. One that
  matches is followed by more until one changes, which passes if it differs from the baseline and
  fails if it still matches; a page that holds still fails at the timeout. Without a baseline it
  fails, and it never writes one.

## Pixels: `toBePerceptuallyNear`

For pixels read back from the page, such as a canvas or WebGL `readPixels`, with no PNG encoding
on the way:

```ts
expect(pixels).toBePerceptuallyNear(expected, { maxDeltaE: 1, within: 0.99 });
```

Both arguments are `{ data, width, height }` with 8-bit RGBA data.

## Options

| Option               | Default            | Meaning                                                        |
| -------------------- | ------------------ | -------------------------------------------------------------- |
| `maxDeltaE`          | `1`                | Largest ΔE00 a pixel can have and still count as unchanged     |
| `maxDiffPixels`      | `0`                | Changed pixels allowed                                         |
| `maxDiffPixelRatio`  |                    | Changed pixels allowed, as a share of all pixels               |
| `ignoreAntialiasing` | `true`             | Skip pixels that look like anti-aliasing                       |
| `ignoreShifts`       | `true`             | Skip pixels that differ only by a sub-pixel move               |
| `ignoreRounding`     | `ignoreShifts`     | Skip pixels within one level of each other in every channel    |
| `within`             | `1`                | `toBePerceptuallyNear`: share of pixels that must be unchanged |
| `timeout`            | the expect timeout | How long to wait for a stable screenshot                       |
| `comparator`         | perceptual         | Any `ImageComparator`, replacing the built-in one              |

Screenshot options (`animations`, `caret`, `scale`, `mask`, `maskColor`, `omitBackground`,
`style`, and for pages `clip` and `fullPage`) pass through to `screenshot()` with
`toHaveScreenshot`'s defaults: animations disabled, caret hidden, CSS scale.

Options are checked at the start of each assertion. Out-of-range options throw `InvalidOptionError`.
Options for the perceptual comparator (`maxDeltaE`, `ignoreAntialiasing`, `ignoreShifts`,
`ignoreRounding`) where a `comparator` replaces it, given with a `comparator` in the same set of
options or in an assertion's options under a suite's `comparator`, don't compile in TypeScript, and
throw `InvalidOptionError` from JavaScript. The compiler says it as "Type 'number' is not assignable
to type 'undefined'" (or 'true' or 'false' for the flags) on one of those four: it means a
`comparator` is in effect, beside it or in the suite. An assertion's own `comparator` over a suite's
`maxDeltaE` is fine: the assertion replaces the comparator for itself, and a suite can't unset its
defaults for one assertion ([suite defaults](extending.md#defaults-for-a-whole-suite) has an
example). An image whose data doesn't hold exactly its width × height RGBA pixels throws
`InvalidImageError`; an unreadable baseline throws `PngDecodeError`.

Each of these is a `PerceptualError` with a `kind`: `invalid-option`, `image-size`,
`invalid-image` or `png-decode`. `isPerceptualError` recognises a caught value by what it checks:
an `Error` whose `kind` is one of the four, with that kind's name and the fields it promises. Its
class isn't checked, so an error from a second copy of the package counts, as does any error that
matches all three; one that only borrows a `kind` doesn't. It narrows the value so that a `switch`
on `kind` reads each kind's own fields, and the compiler checks every kind is handled:

```ts
import { compareImages, isPerceptualError } from '@cwolf-systems/playwright-perceptual/core';

try {
  compareImages(expected, actual);
} catch (error) {
  if (!isPerceptualError(error)) throw error;
  switch (error.kind) {
    case 'invalid-option':
      console.error(`Option ${error.option} is out of range`);
      break;
    case 'image-size':
    case 'invalid-image':
    case 'png-decode':
      console.error(error.message);
      break;
  }
}
```

## Choosing a tolerance

Start with the defaults. Renders that differ only in colour, such as the same scene through
another GPU, usually pass. Sub-pixel movement often does not: see the
[limits](../concepts/how-it-works.md#limits).

Pixels read back from a GPU may differ from an exact reference by a level in some channels, which
in dark or greyish colours can pass ΔE00 1, and at most ΔE00 2.45 in near-black greys. While shift
tolerance is on, those count as rounding and pass; set `ignoreRounding: false` to count them. With
shift tolerance off they count, as in 0.1.0; set `ignoreRounding: true` to pass them there, as a
readback compared against an exact reference may want.

Set `ignoreShifts: false` where a one-pixel move is itself a regression, such as pixel-aligned
icons or borders. Shift tolerance cannot tell a hard edge moved by a whole pixel from one moved by
part of a pixel. Turning it off also counts rounding, unless `ignoreRounding: true`, so every
pixel past `maxDeltaE` counts, as in 0.1.0.

A small allowance, `maxDiffPixelRatio: 0.001`, absorbs isolated stray pixels. It also passes
changes of only a few pixels, like two of the regressions in the
[accuracy benchmark](../benchmarks/accuracy.md), so leave it at zero where a single pixel matters.

## Maps and 3D scenes

- Keep baselines per browser and rendering path. GPU and software rendering differ along tile
  seams and stroke edges by more than the defaults allow.
- Know which path you are testing. Playwright's default headless Chromium renders WebGL in
  software (SwiftShader) even on a machine with a GPU; full Chromium (`channel: 'chromium'`), or
  `--use-angle=metal` on macOS, uses the GPU.
- On Windows CI, Firefox offers WebGL 2 only with the `webgl.force-enabled` preference
  (`launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } }`).
- Fix the camera and the viewport to whole pixels, and wait for tiles and terrain to finish
  loading before the assertion.
- For a WebGL canvas, `toBePerceptuallyNear` on pixels read back with `readPixels` skips PNG
  encoding and the page around the canvas.
