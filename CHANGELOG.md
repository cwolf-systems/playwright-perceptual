# Changelog

## 0.4.0 (unreleased)

What this release is for: settling the API before 1.0. The types a custom comparator or store
implements change shape, the matchers check every option before anything is captured, misuse that
used to pass quietly now throws, and `.not` decides as Playwright's does. It adds the `./core`
entry point, which runs without Playwright, says where a change is in each comparison and failure
message, fails faster, and passes a byte-identical screenshot without decoding it.

### Breaking

- **`.not.toMatchPerceptually` decides as Playwright's `.not.toHaveScreenshot` does.** It took
  one screenshot and failed at once if it matched the baseline. Now a first screenshot that
  matches is followed by more, with Playwright's pauses, until one changes: it passes if that one
  differs from the baseline and fails if it still matches, and a page that holds still fails at
  the timeout, with a message that says so. A first screenshot that differs passes at once, as
  before.
- **Comparison options beside a comparator don't compile.** `ComparatorOption` is replaced by
  `ComparatorChoice`, the perceptual comparator's options or a `comparator`, never both, and the
  matchers of a suite made with its own `comparator` take a `ComparatorOverride`: another
  comparator, but no comparison options. `createPerceptualMatchers` is generic in its defaults to
  say which, and `PerceptualMatchers`, the option types and the matcher types take the choice as
  a type parameter, defaulting to `ComparatorChoice`. The run-time check stays, for JavaScript.
- **A screenshot source's timeout is a `Timeout`**, `{ kind: 'limited', ms }` or
  `{ kind: 'unlimited' }`, in place of a number where `Infinity` meant no limit:
  `ScreenshotSource.timeout` for the whole wait, and the argument to `capture` for the time left.
  The capture loops work from a deadline that is a time or none, so no number stands for "no
  limit". The matchers' `timeout` option is unchanged: a number, 0 for none, as in Playwright.
  `matchSnapshot` throws `InvalidOptionError` for a source whose timeout is neither.
- **`PerceptualError` is abstract**: each error the package throws is one of its four subclasses,
  and carries a `kind`.
- **`isShifted` is removed**: `createShiftDetector()` is the one shift detector. `isShifted` kept
  one tile cache shared by every call, so a `Pixels` object that changed between calls could be
  judged from its old tiles; a detector keeps its own.
- **`Comparison.exceeded` is replaced by `count`**, a `PixelCount`: `{ kind: 'complete' }`, or
  `{ kind: 'stopped' }` when counting stopped once more than the limit asked of `compare` had
  changed. A union of named cases reads, and narrows, more clearly than a boolean whose absence
  meant something too. `count` is optional on `Comparison`, absent meaning complete, so a custom
  comparator that never stops needs no change; it is always set on a `PerceptualComparison`.
  Messages are unchanged.
- **`PerceptualComparison.rounded` is required**, as `where` and `count` are: this package's
  comparator always sets them. It was optional so that hand-built comparisons from before 0.2.0
  type-checked.
- **`SnapshotStore.readBaseline` and `writeBaseline` return promises**, as `record` already did,
  so a store can keep baselines somewhere other than a local disk, and the file store no longer
  blocks the event loop inside an asynchronous matcher. `record('expected', png)` is given the
  baseline as the run leaves it; the file store attaches its baseline file, which holds those
  bytes.

### Faster

- **A failing `toMatchPerceptually` compares every pixel once, not twice.** Its failure message takes
  the comparison its diff image is painted from, and the verdict once the page is stable stops
  counting at the allowance, as it already did while waiting. With every pixel of a 1920×1080
  screenshot changed, a failure's work drops from about 2.17 s to 1.25 s, and at 3200×2000 from
  5.84 s to 3.37 s ([speed page](docs/benchmarks/speed.md#a-failing-assertion)). The message is the
  same.
- **`toBePerceptuallyNear` with `.not` stops counting at its allowance**: a `.not` assertion whose
  pixels differ, as expected, no longer compares every pixel. Without `.not` it compares in full as
  before, since a failure's message needs the full count.
- **A failure's diff image is painted about three times faster**: each pixel's four bytes are
  written directly rather than through two arrays per pixel. Painting the diff image of an
  unchanged 1920×1080 screenshot took about 60 ms and now takes about 18 ms, measured with
  `bench/speed.mjs` on a busy machine (load average 6 to 7). The image is the same, byte for byte.
- A custom `ImageComparator` sees `compare` called with a limit for every screenshot verdict,
  except a first screenshot whose bytes are its baseline's, which isn't compared at all; and a
  failing screenshot's message comes from its `diff`, which the interface describes as `compare`
  plus the painted image; a `diff` whose count or notes differ from `compare`'s now shows in the
  message.
- **A screenshot whose PNG bytes are its baseline's passes without being decoded or compared.**
  When the same browser renders the same page, Playwright's screenshot is usually byte for byte
  the baseline, and the assertion's cost was almost all PNG decoding: about 107 ms of a 1920×1080
  pass, now 0.1 ms (`bench/speed-pass.mjs`). The baseline is decoded only when a screenshot
  differs from it in its bytes. Two consequences: a custom `ImageComparator` is not called for a
  byte-identical screenshot, and an unreadable baseline throws `PngDecodeError` after the first
  screenshot rather than before it.
- **A failing screenshot's diff image is encoded about three times faster**, for a few per cent
  more bytes: it is written with one PNG row filter (Paeth) instead of pngjs's default of trying
  all five on every row. A 1920×1080 diff image of a 10% change encodes in 29.9 ms rather than
  87.7 ms, at 196,195 bytes rather than 191,164 (+2.6%).

### Added

- **Errors carry a `kind`**: `invalid-option`, `image-size`, `invalid-image` or `png-decode`.
  `isPerceptualError(error)` narrows a caught value to `AnyPerceptualError`, the union of the four,
  so a `switch` on `kind` reads each kind's fields and the compiler checks every kind is handled.
  It recognises an error by its name, kind and fields rather than its class: an error from a
  second copy of the package counts, as does any error that matches all three, and one that only
  borrows a kind doesn't. `PerceptualErrorKind` names the kinds.

- **Where the change is.** A comparison reports `where`: `peak`, the counted pixel with the largest
  ΔE00 (`{ x, y, deltaE }`, the first in reading order on a tie), and `bounds`, the smallest box
  holding every counted pixel (`{ x, y, width, height }`); `where` is null when nothing counted.
  The failure message gives both. Pixels set aside as rounding, anti-aliasing or shifts are not in
  either. When counting stopped at the allowance, both cover the pixels read before it stopped, as
  the ΔE00 statistics do. One box covers all counted pixels, however many separate regions they
  form. The types `ChangeLocation`, `Peak` and `PixelBox` are exported. A test that compares a
  whole result, or a failure message, exactly will see the new field and the new line.

- **`createShiftDetector()`** returns a shift detector with a tile cache of its own. The
  comparator makes one for each comparison, so its tiles go when the comparison does. Verdicts are
  unchanged.

- **`@cwolf-systems/playwright-perceptual/core`**, an entry point with everything but the
  matchers. The main entry loads `@playwright/test` as soon as it is imported, since the screenshot
  matcher needs it; `./core` never does, so `compareImages`, `deltaE2000`, `matchSnapshot` and the
  rest can be used from another test runner or a script without Playwright installed. The main
  entry exports the same as before.

### Changed

- **The matchers check their options once, at the start of each assertion**, and refuse two
  cases they used to accept:
  - a negative or `NaN` `timeout`, which put the deadline in the past;
  - `maxDeltaE`, `ignoreAntialiasing`, `ignoreShifts` or `ignoreRounding`, which configure the
    perceptual comparator, where a `comparator` replaces it and they were silently ignored: in
    the same set of options as a `comparator`, or in an assertion's options under a suite's
    `comparator`. An assertion's own `comparator` over a suite's `maxDeltaE` is still accepted,
    since a suite can't unset its defaults for one assertion.

  An out-of-range `maxDiffPixels`, `maxDiffPixelRatio` or `maxDeltaE` now throws before anything
  is captured, including on paths that never compared (a `.not` with no baseline, a missing
  baseline with updates off), and `maxDeltaE` is checked when a custom comparator is used too.

### Fixed

- **A screenshot assertion waits between its first two screenshots, as Playwright does.** It took
  the second straight after the first, so a page still moving could be called stable after two
  screenshots taken back to back. Playwright waits 0, 100, 250 and 500 ms, then 1000 ms, before
  each screenshot; the pauses between screenshots are now 100, 250, 500, then 1000 ms.
- **An image whose data doesn't match its size now throws `InvalidImageError`**, from
  `compareImages`, `PerceptualComparator` and `toBePerceptuallyNear`. Before, data too short for
  its width and height either threw a `RangeError` or, when its bytes weren't aligned for 32-bit
  reads, was compared as far as it went and the missing pixels read as unchanged: two 4×4 images
  holding two pixels each, black against white, reported 2 of 16 pixels changed. Sizes that aren't
  whole numbers ≥ 0, and data longer than its size, are refused too.
- **A page that never settles fails with "Screenshots kept changing"**, and the last two
  screenshots and their diff, as the workflow means it to. Before, the last screenshot was usually
  started with the time nearly gone, and the assertion failed with Playwright's own
  `page.screenshot: Timeout 1ms exceeded.` and no images, in every run tried in Chromium, Firefox
  and WebKit. No screenshot is now started with no time left, and one that runs out of time once
  two have been compared ends the wait as unstable. Any other error, or a timeout before two
  screenshots exist, is thrown as before.
- **A custom `colorDifference` that returns `NaN`, `Infinity` or a negative number throws
  `InvalidOptionError`.** `NaN` or `Infinity` used to count a pixel as changed while the
  message's statistics read `NaN` or `Infinity`, and a negative value counted every changed pixel
  as unchanged. Checked once per colour pair, when the comparator's cache misses.
- A failure message for an image with no pixels gave its share of changed pixels as `NaN%`; it is
  `0.00%`.

### Packaging

- **`engines` says Node 20.19 or later**, not 20. Loading the package from CommonJS, which 0.2.0
  made possible, needs Node 20.19's `require` of ES modules, so earlier 20.x releases could install
  the package and then fail to load it from a CommonJS project. CI's oldest-Node job now runs the
  newest 20.19.x rather than the newest 20.x, and besides the unit tests it builds the package
  and loads it with `require()`.
- **The published declaration files describe only the public API.** Internal helpers were exported
  from the per-module `.d.ts` files in `dist/`, which `exports` already kept out of reach; they are
  now tagged `@internal` and left out by the build's `stripInternal`. The two entry points' types
  are unchanged.

### Stricter: what this repository's CI checks (your tests are unaffected)

- **The public API has a checked-in report.** API Extractor reads the built declarations of each
  entry point, `.` and `./core`, and writes every public name with its signature to `api/`. CI
  fails when the build's API differs from the report, so a change to the public API is visible in
  the pull request that makes it. A new dev dependency, `@microsoft/api-extractor`; nothing changes
  in the published package.
- **The layers between modules are checked.** `tools/modules.json` lists the modules in `src/` by
  layer. A unit test resolves every import in `src/` with the compiler and checks that a module
  imports only lower layers, each through its `index.ts`, never its own `index.ts`, and never with
  `import()`; ESLint's rules, generated from the same list, give the message in the editor. No
  public name changes.

### Docs

- **Where suite options and an assertion's `comparator` meet** is in the extending guide, with
  examples: comparison options beside or under a `comparator` are refused, by the types and at
  run time; an assertion's own `comparator` under a suite's `maxDeltaE` is accepted, and the
  suite's value doesn't apply to it.

## 0.3.0 (2026-11-28)

What this release is for: making the accuracy claims checkable. **It changes no package code**:
nothing under `src/` changed since 0.2.0, so every verdict, option, default and type is as it
was, and nothing needs updating. What changed is the benchmark that judges the package, and the
continuous integration that runs it. The [0.3.0 plan](docs/releases/0.3.0.md) set out each item
with the result that would reject it, before its data was collected. The plan's one change to
the comparison was rejected by those rules, as was issue #2's fix, so neither is in this release.

### Benchmark

- **Every rate carries its 95% interval** (Wilson), in the accuracy tables and the judge's
  summary (`bench/stats.mjs`, checked against Newcombe's published values). With 15 to 39 pairs
  in a group of the design and held-out sets, one pair moves a rate by 3 to 7 points; builds
  judged on the same pairs are compared pair by pair, not by whether their intervals overlap.
- **Should-fail pairs the benchmark lacked**, with frozen labels:
  - a removed line: the chart's grid line, one pixel high, and the map's overlay outline,
    rendered in all three browsers at 1× and 2×;
  - a cases set drawn from scratch (`bench/cases.mjs`): overlay outlines, a grid line and a dark
    divider removed, text changed from subpixel to greyscale anti-aliasing and from hinted to
    unhinted, and a dark theme's text dimmed and its background lightened.

  0.2.0 fails all 20 at both tolerances; Playwright's default passes 11 of them.

- **Self-noise.** Each page is rendered ten times in each browser at 1× and 2×, and every pair
  of renders compared (`npm run bench:accuracy -- --self-noise`). On the maintainer's machine 47
  of the 48 pages rendered the same bytes every time; WebKit's map at 1× differed once in eight
  runs, and again in the judge's render for its baseline. Its 45 pairs are labelled should-match
  and judged as a set whose rates are over pages; 0.2.0 counts no pixel on them.
- **The judge runs in CI on Linux, macOS and Windows**, on pinned runner images. Each run
  publishes its accuracy table to the job summary, and the accuracy page has one section per
  platform, generated by `bench/tables.mjs`. The judge records the SHA-256 of every rendered PNG.

### Stricter: what this repository's CI checks (your tests are unaffected)

- Rendered pairs are checked against a baseline CI made on the same runner image
  (`bench/results/judge-baseline-0.3.0-<platform>.json`). Before, they were compared only on the
  maintainer's machine, before a release.
- Re-run once, three days later on the same commit and a newer weekly image, Linux and Windows
  rendered all 154 pairs they rendered then with the same bytes (the 16 GPU pairs and 14 Firefox
  pairs on the WebGL pages are not rendered there), so a lost rendered verdict there fails the job.
  The 45 self-noise pairs, added after that re-run, are enforced there too. macOS moved four pairs
  of 184 (Firefox on the WebGL pages), so its rendered pairs are reported, not enforced
  (`check-baseline.mjs --report-rendered`). Playwright's fixtures and the synthetic pairs are
  enforced everywhere.
- `check-baseline.mjs` matches machines by runner image where there is one, lists rendered pairs
  whose bytes changed, and counts self-noise pairs apart. It has unit tests, and a test that runs
  it as CI does and checks its exit codes.
- CI warns when a pull request changes the labels, a baseline, `check-baseline.mjs` or the
  workflow, which the judge job reads from the pull request's own tree.

### Tried and not kept

- **Issue #2** (a faint uniform change beside edges set aside as shifts): a move fitted over each
  window, and larger windows, judged on their own branches. Every setting broke one of the plan's
  rules: those that set aside little lost verdicts, and those that lost none set aside nearly as
  much as 0.2.0 or more ([design log](docs/design/shift-tolerance.md#issue-2-judged-for-030)).
  The issue stays open.
- **Global sub-pixel registration** stopped at the plan's second component check, before any
  verdict was looked at: on should-fail pairs in which nothing moved, such as the text rendering
  cases, it finds moves of 0.02 to 0.06 px that it would then explain away
  ([design log](docs/design/registration.md)).

### Not measured

- Labels are still by construction; no person has judged the pairs.
- The tables comparing every comparator come from one machine (macOS, Apple M4), and
  reproducibility in CI rests on one re-run.
- Self-noise was measured on the maintainer's machine only, and which comparators other than this
  package fail WebKit's map's difference is not known.
- Why macOS's four pairs moved, with the weekly image or from run to run.
- A second held-out set, the rendered pairs at 1.5×, is labelled in an open pull request and not
  merged: nothing in this release reads it.
- Speed: nothing in the comparison changed.

### Docs

- The 0.3.0 plan, the two design logs above, and the roadmap's recurring differences: a
  fingerprint and count for differences that come back, with the measurement that would admit it.
- Generic wording for the benchmark's map scenes, fixture comments and test names: overlay
  outlines, tracks and markers, a 3D terrain view. Rendered pixels and pair ids are unchanged.
- CONTRIBUTING says stacked pull requests are merged with merge commits, as they are.

## 0.2.0 (2026-10-23)

What this release is for: it stops passing real colour changes that 0.1.0 took for noise, a tint
across a flat panel, a fainter overlay, a drift of a few levels over texture and changes in slivers
one or two pixels across, and it compares whole-frame changes faster. On 200 probe pairs and 128
held-out pairs, not in the repository, it misses nothing 0.1.0 caught. It is not a broad gain in
accuracy on everyday UI: on the 128 held-out pairs it and 0.1.0 score about the same, and both
share the limits listed below.

### Stricter: may fail renders that passed before

- **Shift tolerance no longer takes a change of colour for a move.** In 0.1.0 it passed any pixel
  within three levels per channel of the colours around it, and a pixel's own old colour is
  always around it, so any change of up to three levels per channel passed as a shift: a tint
  across a flat panel, a dark theme a shade lighter, a GPU readback drifting by two levels. It is
  now one rule about boxes of pixels. A move of under a pixel only carries colour across a box's
  border, and changes the box's total by no more than moving the box a whole pixel would. So at a
  changed pixel one image's box total must lie within the range of the other's at the box and one
  pixel over, give or take rounding, over a 65×65 box and a 5×5 box, and over the pixel alone,
  both ways round, give or take three levels as before. Near the image's border the boxes move
  inward, and the pixel's own test stays on the pixel, so a changed border along an element
  screenshot's own edge counts, and images down to one pixel high or wide are judged.
- **Renders whose colour drifts by two levels or more over an area now fail, over texture too.** A
  drift of one to three levels per channel over smooth texture, which 0.1.0 passes, is counted in
  full. On a downstream renderer's captures of identical input (not included, so not reproducible
  here), one scene whose first capture is one to two levels darker over nearly half the frame now
  fails, as it should.
- **Some pairs that should match count more pixels.** In this repository's benchmark
  (`npm run bench:accuracy`): the 2D map through the GPU against the software rasteriser, which
  already failed, from 894 to 953 at 1× and from 5,067 to 10,034 at 2×; CSS effects through the
  GPU, from 3 to 8 at 1× and from 48 to 85 at 2×, still within 0.1%. On probe pages not included
  here: blurred shadows through the GPU against software at 2×, 313 pixels against 0 (a failure
  with no allowance only); WebKit text against Chromium, 735 against 406; a calendar in WebKit
  against Chromium, 323 against 289, and a canvas dashboard in Firefox against Chromium, 470
  against 298, which now fail at 0.1%; and a list scrolled half a pixel, among other sub-pixel
  moves. Keep one baseline per browser and per device scale.
- **Anti-aliasing detection asks that the flat area beside a slope keep its colour**, give or take
  a level. A uniform change of colour no longer passes there as anti-aliasing.
- If a test starts failing, look at the diff image: red is what counts. If the change is
  acceptable, update the baseline (`--update-snapshots`), or allow a few pixels with
  `maxDiffPixelRatio` where the render is known to be noisy.

### Behaviour changes

- **Rounding is its own class.** A pixel past `maxDeltaE` whose channels each differ by at most
  one level is skipped, counted in `rounded`, noted in the failure message and painted pale blue
  in the diff image. Such a pixel can reach ΔE00 2.45, in near-black greys. `ignoreRounding`
  defaults to on while shift tolerance is on, which in 0.1.0 already skipped these pixels as
  shifts, and to off when `ignoreShifts: false` or the shift detector is `null`, so turning shift
  tolerance off still counts every pixel past `maxDeltaE`, as in 0.1.0. Set
  `ignoreRounding: true` to skip rounding with the detectors off, as a GPU readback compared with
  an exact reference may want, or `ignoreRounding: false` to count it with shift tolerance on.
- `PerceptualComparison.rounded` is new and optional in the type, so comparisons built by hand
  still type-check; the built-in comparator always sets it.
- Playwright 1.64's `default` update mode is supported, and `missing` follows it there: a missing
  baseline is written and the test fails in `default`, and passes in `missing`, as with
  `toHaveScreenshot`. With Playwright before 1.64, `missing` still writes and fails. `UpdateMode`
  gains `'default'`; `matchSnapshot` callers who passed `'missing'` to get a failing write should
  pass `'default'`.
- **The screenshot matcher stops counting past the allowance while it waits for a stable
  screenshot**, and for `.not`, where only the verdict is used; the failure message still comes
  from a full comparison. `ImageComparator.compare` takes an optional third argument, `limit`,
  and a `Comparison` may set `exceeded` when it stopped there. A custom comparator needs no
  change: it may ignore `limit`. Code that calls `compare` itself gets full counts unless it
  passes a limit.
- `isShifted` keeps a summed-area table of the tiles it has read for each `Pixels` object. A
  custom detector built on it must not change an image's pixels while it is being judged; the
  comparator passes new ones for each comparison.
- The comparator asks the built-in anti-aliasing detector once for both images, sharing the check
  that a neighbour kept its colour. A detector passed as `antialiasing` is still asked each way
  round, as before.

### Limits

All but the last are shared with 0.1.0; [How it works](docs/concepts/how-it-works.md#limits)
describes each. Figures are from probe pages not included in this repository.

- **Whole-pixel moves pass:** a one-pixel layout shift, a one-pixel padding change, a one-pixel
  crop. A two-pixel shift counts. `ignoreShifts: false` counts them.
- **Thin lines beside strong edges:** a one-pixel focus ring round a dark control removed,
  recoloured or lightened counts nothing, and so does a one-pixel divider or border between a dark
  and a light area. Anti-aliasing detection compares brightness, not hue. Two pixels wide, they
  count.
- **Element screenshots:** a border along the image's own edge thickened from one to two pixels in
  the same colour counts nothing. Inside a full-page screenshot the same change counts.
- **A ring thickened beside a dark panel** from one to two pixels counts about 2% of its pixels (12
  of 572) at about ΔE00 15.
- **Small changes made only of edge pixels**, such as a comma turned into a period, an I into an
  l or an icon's corner moved one pixel, count few pixels or none: anti-aliasing explains them.
- **A faint change beside an edge that did not move** can pass, as ground three levels darker
  within a few pixels of an edge does.
- **One-pixel lines moved by part of a pixel**, such as bordered cards, table rules, chart grid
  lines or dividers under a fractional transform or scroll, often count more than 0.1% of the
  image: the line's own colour is then nowhere in the other image. On random noise most sub-pixel
  moves count for the same reason.
- **Whole pages moved by part of a pixel fail**, since browsers draw text again at the new
  position, and so do most pairs from different engines or device scales.
- In an image one pixel high or wide, shift tolerance allows no move across it: a sub-pixel move of
  content across such a sliver counts as a change. In 0.1.0 such slivers took any change within
  three levels of the colours nearby for a shift.

### Speed

From `npm run bench` (median of seven, Apple M4, Node 22), run at 0.1.0 and at this release on the
same machine; the tables are in [docs/benchmarks/speed.md](docs/benchmarks/speed.md).

- Fully changed images compare faster: 3200×2000 in 2.94 s, from 5.13 s; 1920×1080 in 0.92 s,
  from 1.22 s; 1280×720 in 0.44 s, from 0.55 s. CIELAB and ΔE are cached in fixed tables,
  anti-aliasing is asked once for both images and stops where no neighbour kept its colour, every
  box total is four reads of a summed-area table, and rounding is checked before the detectors.
- With 10% changed, 3200×2000 takes 312 ms, from 548 ms; 1920×1080 94 ms, from 109 ms.
- Small changes on small images cost more: with 1% of a 1280×720 image changed, 14.4 ms, from
  8.4 ms, and at 1920×1080 21.2 ms, from 18.8 ms. The first changed pixel in a tile of 256 by 512
  pixels reads the whole tile and 66 pixels beyond it. At 3200×2000, 52.9 ms, from 75.5 ms.

### Fixed

- The package can be imported from CommonJS projects, such as Playwright projects without
  `"type": "module"` (Node 20.19 or later). Its `exports` had no condition for `require`, so they
  failed with `No "exports" main defined`.

### Other

- The accuracy benchmark has a synthetic set reproducing four findings from a renderer's tests,
  and reports it pair by pair.
- Source maps carry the TypeScript sources, so stack traces and debuggers show them.
- The matchers' types are exported: `PerceptualMatchers`, `ToMatchPerceptually` and
  `ToBePerceptuallyNear`.

## 0.1.0

First release.

- `toMatchPerceptually`: screenshot assertions judged by CIEDE2000 colour difference, with
  `toHaveScreenshot`'s baselines, update modes, stable-screenshot loop and report attachments.
- `toBePerceptuallyNear`: the same comparison for pixels read back from a canvas.
- Anti-aliasing and sub-pixel shift tolerance, each replaceable or switchable off.
- Speed and accuracy benchmarks against pixelmatch, Playwright's experimental comparator and
  looks-same.
