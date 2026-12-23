# Design log: false failures on other projects' visual suites

Issue #16. The accuracy tables come from pairs this repository built and labelled itself. This
study re-renders other projects' committed screenshot tests, unchanged, and counts how often each
comparator fails them, and checks that each still catches a few real changes planted in the same
pages. This page was committed before the first measured run. The sections up to "Results" are
the pre-registration and are not edited after the run; the results are added below them.

## Selection rule

Projects are taken from a survey of GitHub made for this study (2026-12-22), in its order of
suitability, while they meet all of:

1. a permissive licence (MIT, Apache-2.0, BSD or ISC);
2. screenshot baselines committed to git as PNG files (not Git LFS, not a hosted service), made by
   Playwright's `toHaveScreenshot` or `toMatchSnapshot`, with Chromium among their browsers;
3. their visual tests passed in the project's own CI at the commit taken;
4. the tests run on a macOS host with no account, database or Docker container, and set up in
   under an hour;
5. at least two of the projects draw with canvas, WebGL or SVG charts.

Ionic and Primer were passed over by rule 4 (Docker and builds of a whole design system), and
bqplot, JupyterLab and datamapplot by rule 4 too (a Python environment or a Jupyter server). A
project chosen here whose setup fails is dropped, with the reason, not replaced after results are
seen.

| Project                        | Licence | Commit         | Playwright | Drawing      | Baselines (Chromium)            |
| ------------------------------ | ------- | -------------- | ---------- | ------------ | ------------------------------- |
| recharts/recharts, `test-vr`   | MIT     | `229bfbc8a867` | 1.66.0     | SVG charts   | `-chromium-linux`, legacy theme |
| chartist-js/chartist, `visual` | MIT     | `be0f09e4d9d5` | 1.64.1     | SVG charts   | no platform suffix              |
| jacomyal/sigma.js              | MIT     | `3c023cd784d6` | 1.66.0     | WebGL graphs | no platform suffix              |
| fabricjs/fabric.js, `e2e`      | MIT     | `ee8036ba3724` | 1.66.0     | Canvas 2D    | no platform suffix              |

Each project's baselines were made by its CI on Linux x64 (recharts and chartist in Playwright's
Docker image or on GitHub's Ubuntu runners, sigma.js with SwiftShader, which its config says makes
snapshots identical across machines; fabric.js names its snapshots "the same across platforms").
Their images are MIT-licensed and stay on the machine that ran the study: the repository keeps
the commit of each project, the SHA-256 of every image compared, and the counts.

## What is run

On this Mac only (macOS, Apple M4), with each project's own pinned Playwright and its Chromium,
the Chromium project of each suite only (recharts: `chromium`, its legacy theme). No Linux run:
this repository's CI has no runner that can run other projects' suites, so Linux is not measured.

Each suite runs with a wrapper config that imports the project's own and changes only where
screenshots are written, `updateSnapshots: 'all'`, so that every assertion writes the screenshot
it took (after Playwright's own wait for two identical screenshots), `retries: 0`, and four
workers. Runs:

- **R0, R1, R2**: three runs of the unchanged commit.
- **Planted runs**, one per kind of change, each the same as R0 with one stylesheet given to
  every screenshot through Playwright's `stylePath`, a real change rendered by the browser:
  - **line removed**: one grid line one pixel wide made transparent (recharts, chartist);
  - **colour**: the data marks (lines, bars, areas, sectors; for sigma.js its canvases) made
    darker by `filter: brightness(0.88)` (recharts, chartist, sigma.js);
  - **text**: chart labels set in bold (recharts, chartist).

  fabric.js compares images its tests take themselves (`toMatchSnapshot`), which a stylesheet for
  `toHaveScreenshot` does not reach, so nothing is planted there; sigma.js draws its labels and
  edges into a canvas, so only the colour change applies. A planted pair counts only if the change
  is the change it is labelled as, by the benchmark's own rule: at least 20 pixels past ΔE00 1
  with nothing set aside, some at ΔE00 3 or more. Pairs that fail the rule are dropped, not
  relabelled, and their number reported.

## Comparators

Each at its defaults, with no changed pixels allowed, as each ships:

- **Playwright's default**: Playwright's own PNG comparator (`getComparator('image/png')` from
  playwright-core 1.63, this repository's), threshold 0.2;
- **pixelmatch** 7 at its default threshold, 0.1;
- **this package** at its defaults (ΔE00 1, anti-aliasing, shifts and rounding set aside);
- this package with study 1's spatial filter, only if a setting of it survived that study.

For context only, not judged: Playwright's comparator with the tolerance each project's config
sets for its screenshots (recharts threshold 0.05; chartist threshold 0.05 and 0.1% of pixels;
sigma.js 0.1% of pixels per assertion; fabric.js 2% of pixels).

## Measures

Over the tests of each project that wrote a screenshot in all of R0, R1 and R2:

- **False failures, same machine**: a test fails falsely if the comparator fails R0 against R1 or
  R0 against R2.
- **False failures against the committed baseline**: R0 against the project's committed baseline
  for that test. This is the machine and platform a contributor on a Mac would test on, against
  baselines made on Linux; it is not the platform the baselines were made for.
- **Catch rate**: over the planted pairs that meet the rule, R0 against the planted run.

Each is a count with its rate and 95% Wilson interval, per project and pooled. Tests are the unit;
a project's tests are not independent of each other, so the pooled interval is narrower than the
evidence.

## The falsifier

The package's claim, fewer false failures than Playwright's default without missing real changes,
fails if, on either false-failure measure pooled over the projects, the package's false-failure
count is not lower than Playwright's default's while its catch rate on the planted pairs is equal
or better; or if its catch rate is lower than Playwright's default's. If no comparator fails a
measure falsely, that measure cannot tell them apart, and that is reported as such.

## Not tested

Linux and Windows; Firefox and WebKit; the projects' own tolerances as the judged setting;
changes made in the projects' source rather than through a stylesheet; projects that need Docker
or Python.
