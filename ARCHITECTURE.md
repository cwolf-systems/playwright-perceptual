# Architecture

Playwright assertions that compare screenshots and pixels by perceived colour difference. Plain
TypeScript, one runtime dependency (pngjs), Playwright as a peer.

## Layout

```
src/
  index.ts      the main entry point and the public API: everything in core.ts, and the matchers
  core.ts       the "./core" entry point: everything but the matchers, never loading Playwright
  errors.ts     PerceptualError and one subclass per failure
  color/        packed RGB, sRGB to CIELAB, CIEDE2000
  image/        pixel access, PNG decoding, the anti-aliasing and shift detectors
  compare/      PerceptualComparator, its options, histogram and diff image, and a comparison
                in words for failure messages
  snapshot/     the toHaveScreenshot workflow: the pixel allowance, capture until stable, update
                policy, storage
  matchers/     the two matchers, their defaults and the factory that builds them
```

Each folder in `src/` is a module, and so is each file in `src/` itself. `tools/modules.json` lists
them by layer, lowest first: `color` and `errors`; `image`; `compare`; `snapshot`; `matchers` and
`core`, side by side; `index`. A module imports only modules in lower layers, and a folder module
only through its `index.ts`, its surface for the modules above it. Inside a folder, files import
each other freely, but not the folder's own `index.ts`, which would make a cycle; each folder keeps
its shared types in its own `types.ts`. Nothing in `src/` uses `import()` or `createRequire`, or
imports the package by its own name. `core.ts` sits beside `matchers/` rather than above it, so it
cannot import the matchers, and `./core` never loads Playwright.

`test/architecture/` is the check: it resolves every import in `src/` with the compiler, wherever
its file sits and however its path is spelled, and holds it to the list, and it holds the list to
`src/`. ESLint's import rules are generated from the same list (`tools/modules.mjs` reads it for
both) and match an import's text, so the message comes in the editor, naming the file to import
through. A new module is added to the list, with an `index.ts` if it is a folder.

A folder's `index.ts` serves every module above it, so importing a module loads all of it. In
Node, `./core` evaluates the snapshot module's file store and update policy too, which only the
matchers use; bundlers drop them, as the package has no side effects. A module that is heavy to
load joins an `index.ts` only if everything that imports the folder may load it.

An export is one of three things:

- **Inside its folder only**: exported by a file, not by the folder's `index.ts`.
- **Shared inside the package**: in a folder's `index.ts`, under its "Not public" heading, for the
  modules above it.
- **Public**: named in `core.ts` or `index.ts`, which list every public name explicitly, grouped by
  layer. `api/index.api.md` and `api/core.api.md` record the public API with every signature, and
  CI checks the build against them.

Nothing else is public, even if it is exported: tests import internal files directly, and the
modules above import what a folder's `index.ts` shares. The build sets `stripInternal`, so the
published declaration files describe only the public API, and the tags that drive it follow
rules `test/architecture/` checks:

- Every export that is not public carries `/** @internal */` at its declaration, and so does each
  re-export of one in a folder's `index.ts`, in a statement of its own. No public name carries it.
- The tag is on its own line in a `/** */` block: `/** @internal */`, or ` * @internal` closing a
  longer comment. It appears nowhere else: not in a `//` or `/* */` comment, not in `core.ts` or
  `index.ts`, not on a member of a type. TypeScript strips whatever follows any comment that
  mentions it, so a stray mention silently removes a public declaration.
- A file exports each name on its declaration: no export lists and no `export default` outside
  an `index.ts`, and an `index.ts` or entry point only re-exports, each name listed. The tags can
  only be checked, and stripped, where every export has a declaration to hang from.
- The declarations the build would publish compile on their own. A public type that refers to a
  tagged one fails there, naming the file, rather than in API Extractor.

The snapshot workflow's ports, `ScreenshotSource` and `SnapshotStore`, are in `snapshot/ports.ts`:
the file store implements them, and the workflow and its policy import only them. `color/` knows
nothing of images, `compare/` nothing of Playwright, and `snapshot/` only sees an
`ImageComparator`, a `ScreenshotSource` and a `SnapshotStore`. Only `matchers/env.ts` imports
`@playwright/test` at runtime: it turns the running test into a `SnapshotStore` and an update
mode.

## Positions

**Small parts behind interfaces.** The comparator is an `ImageComparator`, which reports only a
size, a count of changed pixels and notes for the message; the perceptual one adds its ΔE
distribution. Inside it, the colour difference is a function, and each noise detector is a function
that reads pixels through the `Pixels` interface, never the internal `Raster`. Storage is a
`SnapshotStore`, screenshots come from a `ScreenshotSource`. Each can be replaced without touching
the rest, and each is tested on its own with in-memory stand-ins.

**The update policy is data.** What happens in each `--update-snapshots` mode, for each outcome,
is one table in `snapshot/policy.ts`, so it can be read and tested in one place. The workflow in
`snapshot/match.ts` classifies an outcome, looks it up and carries out the decision.

**Outcomes are unions.** A capture is matched, stable or unstable; a judgement is resized or
compared; an outcome is one of six situations, each carrying what its message and diff image
need. Switches over them are exhaustive, so a new case fails to compile until it is handled
everywhere.

**Errors are for misuse.** An invalid option, an image whose data doesn't fit its size, images of
different sizes and an unreadable PNG throw subclasses of `PerceptualError`. Images are checked
where they enter, in `Raster`, so nothing past it reads beyond an image's data. A failed
comparison is an assertion result, never an error.

**The pixel loop is plain.** It runs once per pixel, millions of times a screenshot, so it uses
index loops, typed arrays and packed integers, compares pixels as 32-bit words first, and caches
CIELAB and ΔE by colour. Colour maths and the detectors allocate nothing per pixel. Elsewhere,
clarity wins over speed.

**Equations stay recognisable.** Constants are named and sit at the top of their module, with the
equation numbers of the paper they come from. CIEDE2000 follows Sharma, Wu and Dalal's three steps
in order, and is tested against all 34 of their published pairs.

**Strict TypeScript, ESM only.** `strict`, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes` and `verbatimModuleSyntax`; lint is typescript-eslint's
`strictTypeChecked`. Typed-array reads use `!` where the index is already in range.

## Testing

- `test/` (unit): colour science against published data, the detectors, the comparator, the
  policy table, the workflow with in-memory stores, and the matchers with stand-ins for
  Playwright's page and test info. Coverage is enforced, the matchers included.
- `test/browser/`: the matchers in Chromium, Firefox and WebKit, on fixture pages from text to
  WebGL terrain and GIS scenes. CI runs them on Linux, macOS and Windows, and on the oldest and
  newest supported Playwright.
- `test/runner/`: real Playwright runs in each `--update-snapshots` mode, checking exit codes,
  baselines on disk and report attachments.
- `bench/`: speed, and accuracy against other comparators on labelled pairs, including
  synthetic pairs that reproduce findings reported from other projects (`bench/synthetic.mjs`,
  which the unit tests also use). Results are in `docs/benchmarks/`. The pairs are built in
  `bench/corpus.mjs`. `bench/judge.mjs` judges a build against expected verdicts frozen in
  `bench/judge-labels.json`, and against earlier releases, on accuracy, speed and size, and
  reports the margin by which pairs that should match pass.
