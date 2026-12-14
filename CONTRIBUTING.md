# Contributing

Thank you for helping. This page says what a change needs before it can be merged. Small changes
need little; changes to how images are judged need evidence.

## Setup

```sh
npm ci
npx playwright install --with-deps
```

Node is pinned in `.nvmrc`.

## Every change: CI green

A pull request is merged only when every CI job passes. Run the same checks locally first:

```sh
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npm run api
npm run test:browser
npm run test:runner
npm run test:count -- --check
```

If you add or remove tests, `npm run test:count` updates the count in the README.

`npm run api` checks the API reports in `api/`, one per entry point, against the build in `dist/`,
so build first. They list every public name with its signature, as API Extractor reads them from
the built declarations, and the check fails when a change to the public API has not updated them.
Run `npm run api -- --update` to rewrite them, and commit them with the change. Either way it also
fails on a problem in the public API itself, such as a public type that refers to one its entry
point doesn't export; rewriting the report doesn't clear that, and the message says what to fix.

## What else a change needs

| Change                     | Also needs                                          |
| -------------------------- | --------------------------------------------------- |
| Docs, tests, tooling       | Nothing more                                        |
| A bug fix                  | A test that fails without the fix                   |
| A detector change          | A judge run                                         |
| A change to the public API | The updated API report and a CHANGELOG entry        |
| A new detector design      | An issue first, then approaches judged side by side |

A detector change is anything in `src/image/` or `src/compare/`, or a default that can change a
verdict.

### Judge run

The judge scores a build against expected verdicts in `bench/judge-labels.json`, with no changed
pixels allowed and with 0.1% of the image:

```sh
node bench/judge.mjs --skip-speed --out bench/results/judge-local.json
node bench/check-baseline.mjs bench/results/judge-local.json
```

The second command fails if a pair that `bench/results/judge-baseline-0.2.0.json` judged correctly
is now judged wrongly, or if a pair in the baseline is missing from your run. That baseline's 229
rendered pairs are screenshots whose pixels depend on the machine, so they are compared only on a
machine like the one it was made on (macOS, Apple M4), where the maintainer checks them before
each release; elsewhere it enforces Playwright's 21 fixture pairs and the 19 synthetic pairs.

CI runs the judge on every pull request on Linux, macOS and Windows, each on a pinned runner image.
On each it checks the result against the 0.2.0 baseline, and its rendered pairs against the
baseline CI made on that image, `bench/results/judge-baseline-0.3.0-<platform>.json`, listing any
whose bytes changed. On Linux and Windows a lost rendered verdict fails the job. On macOS, whose
renders were not reproducible between two runs of the same commit three days apart, on a newer
weekly image, rendered pairs are reported and not enforced
([the accuracy page](docs/benchmarks/accuracy.md#reproducible-on-each-platform) says which moved).
Each run's accuracy table (`bench/tables.mjs`) is in its job summary, and its result file is an
artifact. Linux and Windows render 199 of the 229 pairs: the GPU pairs need macOS, and Firefox has
no WebGL there for the terrain and viewer pages.

The judge renders the fixture pages once into `bench/data` and reuses them: add `--render` after
changing a page in `test/browser/fixtures/` or Playwright's version.

Put the judge's accuracy table in your pull request. If the change could affect speed, add
`npm run bench` before and after.

A change that loses a correct verdict is not merged, even if it gains others. If you think a
label is wrong, see [Labels are frozen](#labels-are-frozen).

### Exports: public or internal

Public means named in `src/core.ts` or `src/index.ts`, and recorded in the API reports in `api/`.
Everything else is internal, even if it is exported: a new export in a module is tagged
`/** @internal */`, and if other modules need it, its folder's `index.ts` re-exports it in a tagged
statement under "Not public". Making a name public is a change to the public API: name it in
`core.ts` or `index.ts`, remove its tag, update the API reports and add a CHANGELOG entry. The unit
tests fail until the tags agree with `core.ts` and `index.ts`, and `npm run api` until the reports
agree with the build.

Put the tag on its own line, as `/** @internal */` or as ` * @internal` closing a doc comment, and
nowhere else, not even in a plain comment: the build strips whatever follows any comment that
mentions it. ARCHITECTURE.md lists the rules the tests hold the tags to.

### Public API changes

For any change to an exported type, option, default or behaviour:

- A change to a public name or signature shows in the diff of `api/index.api.md` or
  `api/core.api.md`. A default or a behaviour does not, so look for those yourself.
- Add an entry to `CHANGELOG.md` that says what changed and why.
- Run `npm run test:runner`, which builds the package and loads it as a project that installs it
  would.

Until 1.0, a breaking change removes the old name or behaviour outright: no deprecation period and
no migration notes.

### New detector designs

Replacing how a detector works starts with an issue. Each approach is built on its own branch and
scored by the same judge, unchanged, then compared with `node bench/judge.mjs --compare a.json
b.json`. The reasoning and the variants tried go in a design log in `docs/design/`.

## Labels are frozen

`bench/judge-labels.json` holds the expected verdict for each pair. Changing a label is its own
pull request: one label change and its reason per entry, reviewed on its own, with the baselines
regenerated. Never change a label in the same pull request as the code it would let pass. CI
warns on any pull request that changes the labels, a committed baseline or the check that reads
them.

## Quality floor

- Don't weaken a test, except together with the feature it tests. Removing a feature removes its
  tests; loosening an assertion so that a change passes is not allowed.
- Keep comments that say why. Remove a comment only when the code it explains is gone.
- Write plain code. No golfed code: prefer a named step to a clever expression.

## Public text

Code, docs, commit messages and pull requests are public. Keep them generic: no names of private
projects, internal process names, local paths or personal email addresses. Figures in the docs
must come from a script in this repository, or say that they were measured elsewhere.

## Commits and merging

- Commit under your own name and email address. Pull requests are merged with a merge commit, so
  your commits land on `main` as they are, with your authorship kept. A stack of pull requests,
  each based on the one before, merges bottom first, each retargeted to `main` in turn. Rebase on
  `main`; don't merge `main` into your branch.
- `CWOLFSYSTEMS <info@cwolfsystems.com>` is the maintainer's identity only, for the maintainer's
  own commits. Don't commit under it.
- Each commit is one logical change. Its message says what changed and why.

## Releases

Don't change the version. Publishing to npm is the maintainer's step: a GitHub release runs the
release workflow.
