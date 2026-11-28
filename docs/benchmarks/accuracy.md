# Accuracy

Does each comparator pass what it should and fail what it should? Reproduce with
`npm run bench:accuracy` (`bench/accuracy.mjs`).

## Corpus

Labelled pairs from five sources.

- **Playwright's own image-comparison fixtures** (`tests/image_tools/fixtures` at v1.60.0): 12 pairs
  that should match (Chrome's non-deterministic rendering, WebKit rendering artefacts,
  anti-aliasing cases from looks-same's tests, trivial cases) and 9 that should not (colour changes,
  a missing caret, single pixels, and traps for SSIM-based comparison). They are downloaded on
  first run and not redistributed.
- **This repository's fixture pages** (text, SVG, CSS effects, a scaled image, a canvas chart, a
  WebGL height field, and two GIS scenes: a 2D map of resampled raster tiles with overlay
  outlines, tracks and labelled markers, and a 3D terrain view of hillshaded terrain with
  contours, fog and markers on height stems), rendered in Chromium, Firefox and WebKit:
  - **should match:** a colour change too small to see (15), and the same page through Chromium's
    software rasteriser and through the GPU (8, on machines with a GPU; measured here as
    SwiftShader against ANGLE on Metal, Apple M4);
  - **large regression:** a word changed, an icon removed, a bar taller, a shadow turned red, the
    light moved across, an overlay or a marker gone (24), and a line removed: the chart's middle
    grid line, one pixel high, and the map's blue zone outline, 1.5 px wide, with its fill kept
    (6);
  - **faint regression:** visible but small, ΔE00 3 to 11: text grey lightened, a stroke or bar
    colour nudged, a shadow a third stronger, the light turned a few degrees, an overlay fill a
    little stronger, contour lines a little darker (24);
  - **sub-pixel shift:** text, strokes, paths, the map and the 3D camera moved 0.25–0.3 px,
    invisible but reported apart (15).
- **The same pages at 2× device scale**, rendered the same way: different rasterisation, and shifts
  of 0.5–0.6 device pixels.
- **Synthetic pairs** (`bench/synthetic.mjs`) that reproduce four findings from a renderer's test
  suite, generated from scratch because the original captures carry third-party map tiles. Each
  was checked to produce the same classes of pixel as the capture it stands for:
  - **faint regression:** a translucent surface over dark terrain, its opacity from 35% to 30%;
    two or three levels per channel, ΔE00 up to 2.6, nothing moved;
  - **sub-pixel shift:** the same scene panned 0.3 px, the control for the first;
  - **self-noise, should match:** a label whose anchor lands either side of a pixel boundary in
    two loads, so it moves a whole pixel; and its box one row taller for the same reason. They
    count as should-match because the input is identical, so failing them counts against every
    comparator, though the pixels did change and failing them is defensible;
  - **software vs GPU, should match:** terrain, and terrain under an aliased translucent overlay,
    rasterised exactly and with vertices snapped to 1/16 px;
  - **rounding, should match:** a 4×4 texture magnified bilinearly, exactly and in half
    precision; every channel within one level.
- **Cases** (`bench/cases.mjs`): should-fail pairs the pages lack, generated from scratch so that
  the same bytes reach the comparator on every platform, since browsers switch subpixel text and
  hinting differently on each, and most platforms have neither. Labelled by construction; a unit
  test checks that each changes at least 20 pixels and some by ΔE00 3 or more, and the benchmark
  measures the same for the rendered line-removed pairs (the table at the end of the results):
  - **line removed:** an overlay outline one pixel wide over textured ground, on whole pixels and
    anti-aliased across two; a grid line one pixel high on a chart panel; a divider on a dark
    panel;
  - **text rendering:** the same text with subpixel (RGB stripe, FreeType's default filter) and
    with greyscale anti-aliasing; hinted (stems snapped to whole pixels) and unhinted;
  - **faint regression, dark theme:** a dark panel's text dimmed (ΔE00 4.2), and its background 11
    to 12 levels lighter (ΔE00 3.5).

The first two make the **design set**: the noise detectors were developed while looking at these
results. The third is the **held-out set**, which holds no Playwright fixtures, since those exist
only at their own scale. Shift tolerance's neighbourhood rule and its slack of three levels were
fixed before it was first rendered, but the box rules and the rounding class added since
0.1.0 were measured on it while being developed (see the end of this page). The two GIS scenes
were added to both sets after the noise detectors were designed. The fourth is the **synthetic
set**, reported pair by pair; it was written alongside the changes it motivated, so it shows what
they fix, not how they generalise. The fifth is the **cases set**, also reported pair by pair. It
was added after 0.2.0 and no rule was tuned on it.

## Comparators

Exact bytes; pixelmatch at 0.05, its default 0.1, and Playwright's default 0.2; Playwright's
experimental ssim-cie94, loaded from Playwright's own bundle as its tests do; looks-same at its
default ΔE00 2.3; and this package at ΔE00 1 (its default), 1.5, 2, 2.3 and 3.

Three variants of this package at ΔE00 1.5 compare its noise detection:

- **shifts counted:** `ignoreShifts: false`, anti-aliasing detection only (rounding then counts,
  as in 0.1.0);
- **structural for edges:** Playwright's structural rule in place of anti-aliasing detection, with
  shift tolerance kept. A changed pixel is noise when neither image is flat in its 3×3
  neighbourhood and the 31×31 neighbourhoods are structurally near-identical (SSIM ≥ 0.99);
- **structural only:** the structural rule alone, as in Playwright's comparator.

The structural rule is an experiment in `bench/experiments`, not part of the package.

Each comparator is judged with no changed pixels allowed, and with 0.1% of the image.

## Results

macOS, Apple M4. Each cell counts wrong verdicts, with their share of the group and that share's
95% interval (Wilson, 1927): with 15 to 39 pairs in a group of the design and held-out sets, one
pair moves a share by 3 to 7 points, and a difference of a pair or two between comparators is not
evidence that one is more accurate. Comparators judged on the same pairs are compared by the pairs
one gets right and the other wrong, not by whether their intervals overlap. The tables by pair
instead give each pair's changed pixels (looks-same reports only whether two images differ).

### Design set (113 pairs), no changed pixels allowed

| Comparator                                             | Should match (35): false failures | Large regression (39): missed | Faint regression (24): missed | Sub-pixel shift (15): false failures |
| ------------------------------------------------------ | --------------------------------- | ----------------------------- | ----------------------------- | ------------------------------------ |
| exact bytes                                            | 33 (94%, 81–98%)                  | 0 (0%, 0–9%)                  | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| pixelmatch 0.05                                        | 8 (23%, 12–39%)                   | 1 (3%, 0–13%)                 | 9 (38%, 21–57%)               | 15 (100%, 80–100%)                   |
| pixelmatch 0.1 (its default)                           | 3 (9%, 3–22%)                     | 1 (3%, 0–13%)                 | 21 (88%, 69–96%)              | 15 (100%, 80–100%)                   |
| pixelmatch 0.2 (Playwright default)                    | 2 (6%, 2–19%)                     | 12 (31%, 19–46%)              | 24 (100%, 86–100%)            | 12 (80%, 55–93%)                     |
| ssim-cie94 (Playwright, experimental)                  | 4 (11%, 5–26%)                    | 0 (0%, 0–9%)                  | 3 (13%, 4–31%)                | 15 (100%, 80–100%)                   |
| looks-same (ΔE00 2.3)                                  | 10 (29%, 16–45%)                  | 1 (3%, 0–13%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| perceptual ΔE00 1                                      | 8 (23%, 12–39%)                   | 0 (0%, 0–9%)                  | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 1.5                                    | 7 (20%, 10–36%)                   | 0 (0%, 0–9%)                  | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 2                                      | 7 (20%, 10–36%)                   | 1 (3%, 0–13%)                 | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 2.3                                    | 7 (20%, 10–36%)                   | 1 (3%, 0–13%)                 | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 3                                      | 6 (17%, 8–33%)                    | 1 (3%, 0–13%)                 | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 1.5, shifts counted                    | 12 (34%, 21–51%)                  | 0 (0%, 0–9%)                  | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| perceptual ΔE00 1.5, structural for edges (experiment) | 3 (9%, 3–22%)                     | 0 (0%, 0–9%)                  | 3 (13%, 4–31%)                | 12 (80%, 55–93%)                     |
| perceptual ΔE00 1.5, structural only (experiment)      | 4 (11%, 5–26%)                    | 0 (0%, 0–9%)                  | 3 (13%, 4–31%)                | 15 (100%, 80–100%)                   |

### Design set, 0.1% of the image allowed

| Comparator                                             | Should match (35): false failures | Large regression (39): missed | Faint regression (24): missed | Sub-pixel shift (15): false failures |
| ------------------------------------------------------ | --------------------------------- | ----------------------------- | ----------------------------- | ------------------------------------ |
| exact bytes                                            | 29 (83%, 67–92%)                  | 2 (5%, 1–17%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| pixelmatch 0.05                                        | 2 (6%, 2–19%)                     | 3 (8%, 3–20%)                 | 9 (38%, 21–57%)               | 12 (80%, 55–93%)                     |
| pixelmatch 0.1 (its default)                           | 1 (3%, 1–15%)                     | 3 (8%, 3–20%)                 | 21 (88%, 69–96%)              | 12 (80%, 55–93%)                     |
| pixelmatch 0.2 (Playwright default)                    | 0 (0%, 0–10%)                     | 14 (36%, 23–52%)              | 24 (100%, 86–100%)            | 8 (53%, 30–75%)                      |
| ssim-cie94 (Playwright, experimental)                  | 2 (6%, 2–19%)                     | 2 (5%, 1–17%)                 | 3 (13%, 4–31%)                | 15 (100%, 80–100%)                   |
| looks-same (ΔE00 2.3)                                  | 10 (29%, 16–45%)                  | 1 (3%, 0–13%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| perceptual ΔE00 1                                      | 2 (6%, 2–19%)                     | 2 (5%, 1–17%)                 | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 1.5                                    | 2 (6%, 2–19%)                     | 2 (5%, 1–17%)                 | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 2                                      | 2 (6%, 2–19%)                     | 3 (8%, 3–20%)                 | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 2.3                                    | 2 (6%, 2–19%)                     | 3 (8%, 3–20%)                 | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 3                                      | 2 (6%, 2–19%)                     | 3 (8%, 3–20%)                 | 3 (13%, 4–31%)                | 9 (60%, 36–80%)                      |
| perceptual ΔE00 1.5, shifts counted                    | 6 (17%, 8–33%)                    | 2 (5%, 1–17%)                 | 0 (0%, 0–14%)                 | 12 (80%, 55–93%)                     |
| perceptual ΔE00 1.5, structural for edges (experiment) | 1 (3%, 1–15%)                     | 2 (5%, 1–17%)                 | 3 (13%, 4–31%)                | 12 (80%, 55–93%)                     |
| perceptual ΔE00 1.5, structural only (experiment)      | 2 (6%, 2–19%)                     | 2 (5%, 1–17%)                 | 3 (13%, 4–31%)                | 15 (100%, 80–100%)                   |

### Held-out set (92 pairs), no changed pixels allowed

| Comparator                                             | Should match (23): false failures | Large regression (30): missed | Faint regression (24): missed | Sub-pixel shift (15): false failures |
| ------------------------------------------------------ | --------------------------------- | ----------------------------- | ----------------------------- | ------------------------------------ |
| exact bytes                                            | 23 (100%, 86–100%)                | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| pixelmatch 0.05                                        | 4 (17%, 7–37%)                    | 0 (0%, 0–11%)                 | 9 (38%, 21–57%)               | 15 (100%, 80–100%)                   |
| pixelmatch 0.1 (its default)                           | 2 (9%, 2–27%)                     | 0 (0%, 0–11%)                 | 21 (88%, 69–96%)              | 15 (100%, 80–100%)                   |
| pixelmatch 0.2 (Playwright default)                    | 1 (4%, 1–21%)                     | 9 (30%, 17–48%)               | 24 (100%, 86–100%)            | 12 (80%, 55–93%)                     |
| ssim-cie94 (Playwright, experimental)                  | 4 (17%, 7–37%)                    | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| looks-same (ΔE00 2.3)                                  | 5 (22%, 10–42%)                   | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| perceptual ΔE00 1                                      | 4 (17%, 7–37%)                    | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 14 (93%, 70–99%)                     |
| perceptual ΔE00 1.5                                    | 4 (17%, 7–37%)                    | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 14 (93%, 70–99%)                     |
| perceptual ΔE00 2                                      | 3 (13%, 5–32%)                    | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 14 (93%, 70–99%)                     |
| perceptual ΔE00 2.3                                    | 3 (13%, 5–32%)                    | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 14 (93%, 70–99%)                     |
| perceptual ΔE00 3                                      | 3 (13%, 5–32%)                    | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 14 (93%, 70–99%)                     |
| perceptual ΔE00 1.5, shifts counted                    | 5 (22%, 10–42%)                   | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| perceptual ΔE00 1.5, structural for edges (experiment) | 2 (9%, 2–27%)                     | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| perceptual ΔE00 1.5, structural only (experiment)      | 4 (17%, 7–37%)                    | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |

### Held-out set, 0.1% of the image allowed

| Comparator                                             | Should match (23): false failures | Large regression (30): missed | Faint regression (24): missed | Sub-pixel shift (15): false failures |
| ------------------------------------------------------ | --------------------------------- | ----------------------------- | ----------------------------- | ------------------------------------ |
| exact bytes                                            | 23 (100%, 86–100%)                | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| pixelmatch 0.05                                        | 2 (9%, 2–27%)                     | 0 (0%, 0–11%)                 | 9 (38%, 21–57%)               | 9 (60%, 36–80%)                      |
| pixelmatch 0.1 (its default)                           | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 21 (88%, 69–96%)              | 9 (60%, 36–80%)                      |
| pixelmatch 0.2 (Playwright default)                    | 0 (0%, 0–14%)                     | 9 (30%, 17–48%)               | 24 (100%, 86–100%)            | 2 (13%, 4–38%)                       |
| ssim-cie94 (Playwright, experimental)                  | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 3 (13%, 4–31%)                | 15 (100%, 80–100%)                   |
| looks-same (ΔE00 2.3)                                  | 5 (22%, 10–42%)                   | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 15 (100%, 80–100%)                   |
| perceptual ΔE00 1                                      | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 9 (60%, 36–80%)                      |
| perceptual ΔE00 1.5                                    | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 9 (60%, 36–80%)                      |
| perceptual ΔE00 2                                      | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 9 (60%, 36–80%)                      |
| perceptual ΔE00 2.3                                    | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 9 (60%, 36–80%)                      |
| perceptual ΔE00 3                                      | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 3 (13%, 4–31%)                | 9 (60%, 36–80%)                      |
| perceptual ΔE00 1.5, shifts counted                    | 4 (17%, 7–37%)                    | 0 (0%, 0–11%)                 | 0 (0%, 0–14%)                 | 10 (67%, 42–85%)                     |
| perceptual ΔE00 1.5, structural for edges (experiment) | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 3 (13%, 4–31%)                | 9 (60%, 36–80%)                      |
| perceptual ΔE00 1.5, structural only (experiment)      | 1 (4%, 1–21%)                     | 0 (0%, 0–11%)                 | 3 (13%, 4–31%)                | 15 (100%, 80–100%)                   |

### Synthetic set (7 pairs), no changed pixels allowed

| Comparator                                             | Should match (5): false failures | Large regression (0): missed | Faint regression (1): missed | Sub-pixel shift (1): false failures |
| ------------------------------------------------------ | -------------------------------- | ---------------------------- | ---------------------------- | ----------------------------------- |
| exact bytes                                            | 5 (100%, 57–100%)                | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| pixelmatch 0.05                                        | 3 (60%, 23–88%)                  | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| pixelmatch 0.1 (its default)                           | 3 (60%, 23–88%)                  | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| pixelmatch 0.2 (Playwright default)                    | 2 (40%, 12–77%)                  | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| ssim-cie94 (Playwright, experimental)                  | 3 (60%, 23–88%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| looks-same (ΔE00 2.3)                                  | 3 (60%, 23–88%)                  | 0                            | 1 (100%, 21–100%)            | 1 (100%, 21–100%)                   |
| perceptual ΔE00 1                                      | 3 (60%, 23–88%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| perceptual ΔE00 1.5                                    | 3 (60%, 23–88%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| perceptual ΔE00 2                                      | 3 (60%, 23–88%)                  | 0                            | 0 (0%, 0–79%)                | 0 (0%, 0–79%)                       |
| perceptual ΔE00 2.3                                    | 3 (60%, 23–88%)                  | 0                            | 0 (0%, 0–79%)                | 0 (0%, 0–79%)                       |
| perceptual ΔE00 3                                      | 3 (60%, 23–88%)                  | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| perceptual ΔE00 1.5, shifts counted                    | 3 (60%, 23–88%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| perceptual ΔE00 1.5, structural for edges (experiment) | 3 (60%, 23–88%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| perceptual ΔE00 1.5, structural only (experiment)      | 3 (60%, 23–88%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |

### Synthetic set, 0.1% of the image allowed

| Comparator                                             | Should match (5): false failures | Large regression (0): missed | Faint regression (1): missed | Sub-pixel shift (1): false failures |
| ------------------------------------------------------ | -------------------------------- | ---------------------------- | ---------------------------- | ----------------------------------- |
| exact bytes                                            | 4 (80%, 38–96%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| pixelmatch 0.05                                        | 2 (40%, 12–77%)                  | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| pixelmatch 0.1 (its default)                           | 2 (40%, 12–77%)                  | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| pixelmatch 0.2 (Playwright default)                    | 1 (20%, 4–62%)                   | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| ssim-cie94 (Playwright, experimental)                  | 2 (40%, 12–77%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| looks-same (ΔE00 2.3)                                  | 3 (60%, 23–88%)                  | 0                            | 1 (100%, 21–100%)            | 1 (100%, 21–100%)                   |
| perceptual ΔE00 1                                      | 0 (0%, 0–43%)                    | 0                            | 0 (0%, 0–79%)                | 0 (0%, 0–79%)                       |
| perceptual ΔE00 1.5                                    | 0 (0%, 0–43%)                    | 0                            | 0 (0%, 0–79%)                | 0 (0%, 0–79%)                       |
| perceptual ΔE00 2                                      | 0 (0%, 0–43%)                    | 0                            | 0 (0%, 0–79%)                | 0 (0%, 0–79%)                       |
| perceptual ΔE00 2.3                                    | 0 (0%, 0–43%)                    | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| perceptual ΔE00 3                                      | 0 (0%, 0–43%)                    | 0                            | 1 (100%, 21–100%)            | 0 (0%, 0–79%)                       |
| perceptual ΔE00 1.5, shifts counted                    | 2 (40%, 12–77%)                  | 0                            | 0 (0%, 0–79%)                | 1 (100%, 21–100%)                   |
| perceptual ΔE00 1.5, structural for edges (experiment) | 0 (0%, 0–43%)                    | 0                            | 0 (0%, 0–79%)                | 0 (0%, 0–79%)                       |
| perceptual ΔE00 1.5, structural only (experiment)      | 2 (40%, 12–77%)                  | 0                            | 0 (0%, 0–79%)                | 0 (0%, 0–79%)                       |

### Synthetic set, changed pixels by pair (bold: wrong verdict with none allowed)

| Comparator                                             | 1: surface opacity 35% → 30% (fail) | 1: surface panned 0.3 px (match) | 2: label moved a pixel (match) | 2: label box one row taller (match) | 3: terrain, snapped vertices (match) | 3: geofence, snapped vertices (match) | 4: bilinear in half precision (match) |
| ------------------------------------------------------ | ----------------------------------- | -------------------------------- | ------------------------------ | ----------------------------------- | ------------------------------------ | ------------------------------------- | ------------------------------------- |
| exact bytes                                            | 26985                               | **23283**                        | **120**                        | **34**                              | **17447**                            | **16415**                             | **1297**                              |
| pixelmatch 0.05                                        | **0**                               | 0                                | **116**                        | **32**                              | 0                                    | **213**                               | 0                                     |
| pixelmatch 0.1 (its default)                           | **0**                               | 0                                | **116**                        | **32**                              | 0                                    | **213**                               | 0                                     |
| pixelmatch 0.2 (Playwright default)                    | **0**                               | 0                                | **98**                         | **8**                               | 0                                    | 0                                     | 0                                     |
| ssim-cie94 (Playwright, experimental)                  | 728                                 | **73**                           | **120**                        | **34**                              | 0                                    | **218**                               | 0                                     |
| looks-same (ΔE00 2.3)                                  | **0**                               | **differ**                       | **differ**                     | **differ**                          | 0                                    | **differ**                            | 0                                     |
| perceptual ΔE00 1                                      | 21348                               | **10**                           | **2**                          | **5**                               | 0                                    | **31**                                | 0                                     |
| perceptual ΔE00 1.5                                    | 4043                                | **3**                            | **2**                          | **5**                               | 0                                    | **31**                                | 0                                     |
| perceptual ΔE00 2                                      | 1598                                | 0                                | **2**                          | **5**                               | 0                                    | **31**                                | 0                                     |
| perceptual ΔE00 2.3                                    | 1                                   | 0                                | **2**                          | **5**                               | 0                                    | **31**                                | 0                                     |
| perceptual ΔE00 3                                      | **0**                               | 0                                | **2**                          | **5**                               | 0                                    | **31**                                | 0                                     |
| perceptual ΔE00 1.5, shifts counted                    | 4259                                | **301**                          | **116**                        | **32**                              | 0                                    | **213**                               | 0                                     |
| perceptual ΔE00 1.5, structural for edges (experiment) | 84                                  | **2**                            | **2**                          | **5**                               | 0                                    | **31**                                | 0                                     |
| perceptual ΔE00 1.5, structural only (experiment)      | 90                                  | **62**                           | **120**                        | **34**                              | 0                                    | **218**                               | 0                                     |

### Cases set (8 pairs), no changed pixels allowed

| Comparator                                             | Should match (0): false failures | Large regression (6): missed | Faint regression (2): missed | Sub-pixel shift (0): false failures |
| ------------------------------------------------------ | -------------------------------- | ---------------------------- | ---------------------------- | ----------------------------------- |
| exact bytes                                            | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| pixelmatch 0.05                                        | 0                                | 0 (0%, 0–39%)                | 1 (50%, 9–91%)               | 0                                   |
| pixelmatch 0.1 (its default)                           | 0                                | 0 (0%, 0–39%)                | 2 (100%, 34–100%)            | 0                                   |
| pixelmatch 0.2 (Playwright default)                    | 0                                | 3 (50%, 19–81%)              | 2 (100%, 34–100%)            | 0                                   |
| ssim-cie94 (Playwright, experimental)                  | 0                                | 0 (0%, 0–39%)                | 1 (50%, 9–91%)               | 0                                   |
| looks-same (ΔE00 2.3)                                  | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 1                                      | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 1.5                                    | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 2                                      | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 2.3                                    | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 3                                      | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 1.5, shifts counted                    | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 1.5, structural for edges (experiment) | 0                                | 0 (0%, 0–39%)                | 1 (50%, 9–91%)               | 0                                   |
| perceptual ΔE00 1.5, structural only (experiment)      | 0                                | 0 (0%, 0–39%)                | 1 (50%, 9–91%)               | 0                                   |

### Cases set, 0.1% of the image allowed

| Comparator                                             | Should match (0): false failures | Large regression (6): missed | Faint regression (2): missed | Sub-pixel shift (0): false failures |
| ------------------------------------------------------ | -------------------------------- | ---------------------------- | ---------------------------- | ----------------------------------- |
| exact bytes                                            | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| pixelmatch 0.05                                        | 0                                | 0 (0%, 0–39%)                | 1 (50%, 9–91%)               | 0                                   |
| pixelmatch 0.1 (its default)                           | 0                                | 0 (0%, 0–39%)                | 2 (100%, 34–100%)            | 0                                   |
| pixelmatch 0.2 (Playwright default)                    | 0                                | 3 (50%, 19–81%)              | 2 (100%, 34–100%)            | 0                                   |
| ssim-cie94 (Playwright, experimental)                  | 0                                | 0 (0%, 0–39%)                | 1 (50%, 9–91%)               | 0                                   |
| looks-same (ΔE00 2.3)                                  | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 1                                      | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 1.5                                    | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 2                                      | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 2.3                                    | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 3                                      | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 1.5, shifts counted                    | 0                                | 0 (0%, 0–39%)                | 0 (0%, 0–66%)                | 0                                   |
| perceptual ΔE00 1.5, structural for edges (experiment) | 0                                | 0 (0%, 0–39%)                | 1 (50%, 9–91%)               | 0                                   |
| perceptual ΔE00 1.5, structural only (experiment)      | 0                                | 0 (0%, 0–39%)                | 1 (50%, 9–91%)               | 0                                   |

### Cases set, changed pixels by pair (bold: wrong verdict with none allowed)

| Comparator                                             | overlay outline removed, on whole pixels (fail) | overlay outline removed, across two pixels (fail) | grid line removed (fail) | dark theme, divider removed (fail) | text, subpixel to greyscale anti-aliasing (fail) | text, hinted to unhinted (fail) | dark theme, text dimmed (fail) | dark theme, background a shade lighter (fail) |
| ------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------- | ------------------------ | ---------------------------------- | ------------------------------------------------ | ------------------------------- | ------------------------------ | --------------------------------------------- |
| exact bytes                                            | 576                                             | 1188                                              | 130                      | 304                                | 2889                                             | 2168                            | 3176                           | 62688                                         |
| pixelmatch 0.05                                        | 575                                             | 997                                               | 120                      | 304                                | 1042                                             | 586                             | 1017                           | **0**                                         |
| pixelmatch 0.1 (its default)                           | 575                                             | 763                                               | 120                      | 304                                | 708                                              | 505                             | **0**                          | **0**                                         |
| pixelmatch 0.2 (Playwright default)                    | 575                                             | 355                                               | **0**                    | **0**                              | **0**                                            | 150                             | **0**                          | **0**                                         |
| ssim-cie94 (Playwright, experimental)                  | 576                                             | 1188                                              | 120                      | 304                                | 2756                                             | 2168                            | **0**                          | 60573                                         |
| looks-same (ΔE00 2.3)                                  | differ                                          | differ                                            | differ                   | differ                             | differ                                           | differ                          | differ                         | differ                                        |
| perceptual ΔE00 1                                      | 575                                             | 1186                                              | 120                      | 304                                | 633                                              | 492                             | 1350                           | 62215                                         |
| perceptual ΔE00 1.5                                    | 575                                             | 1186                                              | 120                      | 304                                | 633                                              | 488                             | 1304                           | 62215                                         |
| perceptual ΔE00 2                                      | 575                                             | 1186                                              | 120                      | 304                                | 633                                              | 488                             | 1304                           | 62197                                         |
| perceptual ΔE00 2.3                                    | 575                                             | 1186                                              | 120                      | 304                                | 633                                              | 488                             | 1304                           | 61574                                         |
| perceptual ΔE00 3                                      | 575                                             | 1186                                              | 120                      | 304                                | 633                                              | 484                             | 1298                           | 60690                                         |
| perceptual ΔE00 1.5, shifts counted                    | 575                                             | 1186                                              | 120                      | 304                                | 1196                                             | 593                             | 1332                           | 62215                                         |
| perceptual ΔE00 1.5, structural for edges (experiment) | 576                                             | 1188                                              | 120                      | 304                                | 663                                              | 1002                            | **0**                          | 61363                                         |
| perceptual ΔE00 1.5, structural only (experiment)      | 576                                             | 1188                                              | 120                      | 304                                | 2638                                             | 2155                            | **0**                          | 61363                                         |

### Self-noise: each page rendered ten times

Each page, in each browser at 1× and at 2×, 48 in all, rendered ten times in one browser, each
time in a fresh page, and all 45 pairs of renders compared by every comparator.
`npm run bench:accuracy -- --self-noise` runs this set alone. Pairs of one page are not
independent, so rates are over pages. The hypothesis, stated before the data: every page renders
the same bytes ten times. Any of a page's 45 pairs that differs rejects it for that page.

On this machine the set ran eight times at 1× and seven at 2×: twice in the full benchmark, five
times alone, and once at 1× alone while it was written. In that first run WebKit's map at 1×
differed: one render of the ten, so 9 of its 45 pairs. In the seven runs since, it rendered the
same bytes every time, as did every other page in every run. So the hypothesis holds for 47 of the
48 pages and is rejected for WebKit's map at 1×. Its 45 pairs are therefore in the judge's
benchmark as should-match, a self-noise set of their own (`bench/judge.mjs`). In the judge's render
for the committed 0.2.0 baseline it differed again, one render of ten, and this package at its
defaults counts no pixel on any of its pairs: that is the floor beside the page's other pairs.
Which other comparators fail it was not measured.

Pages failed, out of 48, in the last full run:

| Comparator                                             | 0% allowed   | 0.1% allowed |
| ------------------------------------------------------ | ------------ | ------------ |
| exact bytes                                            | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| pixelmatch 0.05                                        | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| pixelmatch 0.1 (its default)                           | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| pixelmatch 0.2 (Playwright default)                    | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| ssim-cie94 (Playwright, experimental)                  | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| looks-same (ΔE00 2.3)                                  | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| perceptual ΔE00 1                                      | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| perceptual ΔE00 1.5                                    | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| perceptual ΔE00 2                                      | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| perceptual ΔE00 2.3                                    | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| perceptual ΔE00 3                                      | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| perceptual ΔE00 1.5, shifts counted                    | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| perceptual ΔE00 1.5, structural for edges (experiment) | 0 (0%, 0–7%) | 0 (0%, 0–7%) |
| perceptual ΔE00 1.5, structural only (experiment)      | 0 (0%, 0–7%) | 0 (0%, 0–7%) |

### Should-fail pairs: the change each makes

Each removed-line and case pair with every noise class counted: the pixels past ΔE00 1 and the
largest ΔE00. A pair with fewer than 20 such pixels, or none at ΔE00 3 or more, is not the change
it is labelled as and is dropped, not relabelled. All 20 meet it on this machine.

| Pair                                                       | Past ΔE00 1, nothing set aside | Largest ΔE00 | At least 20, some ΔE00 3 or more |
| ---------------------------------------------------------- | ------------------------------ | ------------ | -------------------------------- |
| rendered/line removed/chromium/chart                       | 128                            | 9.0          | yes                              |
| rendered/line removed/chromium/map                         | 713                            | 69.2         | yes                              |
| rendered/line removed/firefox/chart                        | 128                            | 9.0          | yes                              |
| rendered/line removed/firefox/map                          | 713                            | 69.5         | yes                              |
| rendered/line removed/webkit/chart                         | 128                            | 8.9          | yes                              |
| rendered/line removed/webkit/map                           | 677                            | 70.0         | yes                              |
| rendered 2×/line removed/chromium/chart                    | 1041                           | 7.1          | yes                              |
| rendered 2×/line removed/chromium/map                      | 3936                           | 62.5         | yes                              |
| rendered 2×/line removed/firefox/chart                     | 1041                           | 7.1          | yes                              |
| rendered 2×/line removed/firefox/map                       | 3939                           | 62.8         | yes                              |
| rendered 2×/line removed/webkit/chart                      | 1008                           | 8.0          | yes                              |
| rendered 2×/line removed/webkit/map                        | 3701                           | 66.8         | yes                              |
| synthetic/cases/overlay outline removed, on whole pixels   | 576                            | 28.0         | yes                              |
| synthetic/cases/overlay outline removed, across two pixels | 1188                           | 39.2         | yes                              |
| synthetic/cases/grid line removed                          | 130                            | 8.9          | yes                              |
| synthetic/cases/dark theme, divider removed                | 304                            | 10.6         | yes                              |
| synthetic/cases/text, subpixel to greyscale anti-aliasing  | 2765                           | 28.1         | yes                              |
| synthetic/cases/text, hinted to unhinted                   | 2159                           | 63.1         | yes                              |
| synthetic/cases/dark theme, text dimmed                    | 3004                           | 4.2          | yes                              |
| synthetic/cases/dark theme, background a shade lighter     | 62363                          | 3.5          | yes                              |

## In CI, by platform

This package at its defaults, judged by `bench/judge.mjs` on each of CI's pinned runner images.
The tables are `node bench/tables.mjs` on the baselines CI made there,
`bench/results/judge-baseline-0.3.0-<platform>.json`; every CI run prints its own to the job
summary. The sets are the judge's: the synthetic set includes the cases, and the self-noise set
holds the 45 pairs of ten renders of WebKit's map at 1×.

On Linux and Windows, 30 labelled pairs are not rendered: the 16 GPU pairs, which the benchmark
renders only on macOS, and the 14 pairs of the WebGL pages in Firefox, which has no WebGL there.
The macOS runner has a GPU for Chromium: with the GPU pairs' flags it reports "ANGLE Metal
Renderer: Apple Paravirtual device", and each of the 16 GPU pairs differs in bytes from software
rendering (measured once, in the run below).

### Reproducible on each platform

The judge jobs of one CI run
([run 45598860344](https://github.com/cwolf-systems/playwright-perceptual/actions/runs/45598860344),
head `ba1b41f`, judged at the pull request's merge commit `3e60f62`, 2026-11-25), whose result
files were the first per-platform baselines, were run again on 2026-11-28 on the same commit. Each
re-run's result was checked against the baseline made from the first run, with
`node bench/check-baseline.mjs judge.json --baseline <that baseline>`. The baselines above were
made later on the same images, with the self-noise labels.
By the [0.3.0 plan](../releases/0.3.0.md), any rendered pair whose bytes differ makes a platform
not reproducible: CI then reports its rendered pairs but does not enforce them
(`check-baseline.mjs --report-rendered`). Playwright's fixtures and the synthetic set are enforced
everywhere.

| Platform | Image, first run            | Image, second run           | Rendered pairs with the same bytes | Verdicts changed | Rendered pairs in CI |
| -------- | --------------------------- | --------------------------- | ---------------------------------- | ---------------- | -------------------- |
| Linux    | ubuntu24 20261116.376.1     | ubuntu24 20261122.23.1      | 154 of 154                         | 0                | enforced             |
| macOS    | macos15 20261118.0550.1     | macos15 20261123.0558.1     | 180 of 184                         | 0                | reported             |
| Windows  | win25-vs2026 20261116.315.1 | win25-vs2026 20261123.321.1 | 154 of 154                         | 0                | enforced             |

On macOS the four pairs that moved are Firefox on the WebGL pages: `rendered/colour/firefox/terrain`,
`rendered/colour/firefox/viewer`, `rendered/regression/firefox/terrain` and
`rendered 2×/faint regression/firefox/terrain`. Their counted pixels did not change. The second
run was on a newer weekly version of each image, so whether macOS's pairs moved with the image or
from one run to the next was not measured; either way CI runs on the current weekly version.
Linux and Windows held across a week of image updates as well as three days.

### Linux, runner image ubuntu24 20261116.376.1 (AMD EPYC 7763 64-Core Processor)

ci at bfd0f39, Node v22.23.5; 154 rendered pairs, and 45 self-noise pairs of 1 page. Each cell: wrong verdicts, their share of the group and its 95% interval (Wilson); in the self-noise set, over pages.

| Set        | Pairs | Should match: failed, none allowed | Should fail: passed, none allowed | Should match: failed, 0.1% allowed | Should fail: passed, 0.1% allowed |
| ---------- | ----- | ---------------------------------- | --------------------------------- | ---------------------------------- | --------------------------------- |
| design     | 98    | 15 (38%, 25–54%)                   | 0 (0%, 0–6%)                      | 12 (31%, 19–46%)                   | 2 (3%, 1–12%)                     |
| held-out   | 77    | 14 (52%, 34–69%)                   | 0 (0%, 0–7%)                      | 9 (33%, 19–52%)                    | 0 (0%, 0–7%)                      |
| self-noise | 45    | 0 (0%, 0–79%)                      | 0                                 | 0 (0%, 0–79%)                      | 0                                 |
| synthetic  | 19    | 4 (57%, 25–84%)                    | 1 (8%, 1–35%)                     | 0 (0%, 0–35%)                      | 1 (8%, 1–35%)                     |

### macOS, runner image macos15 20261118.0550.1 (Apple M1 (Virtual))

ci at bfd0f39, Node v22.23.5; 184 rendered pairs, and 45 self-noise pairs of 1 page. Each cell: wrong verdicts, their share of the group and its 95% interval (Wilson); in the self-noise set, over pages.

| Set        | Pairs | Should match: failed, none allowed | Should fail: passed, none allowed | Should match: failed, 0.1% allowed | Should fail: passed, 0.1% allowed |
| ---------- | ----- | ---------------------------------- | --------------------------------- | ---------------------------------- | --------------------------------- |
| design     | 113   | 20 (40%, 28–54%)                   | 0 (0%, 0–6%)                      | 14 (28%, 17–42%)                   | 2 (3%, 1–11%)                     |
| held-out   | 92    | 18 (47%, 32–63%)                   | 0 (0%, 0–7%)                      | 10 (26%, 15–42%)                   | 0 (0%, 0–7%)                      |
| self-noise | 45    | 0 (0%, 0–79%)                      | 0                                 | 0 (0%, 0–79%)                      | 0                                 |
| synthetic  | 19    | 4 (57%, 25–84%)                    | 1 (8%, 1–35%)                     | 0 (0%, 0–35%)                      | 1 (8%, 1–35%)                     |

### Windows, runner image win25-vs2026 20261116.315.1 (AMD EPYC 7763 64-Core Processor)

ci at bfd0f39, Node v22.23.5; 154 rendered pairs, and 45 self-noise pairs of 1 page. Each cell: wrong verdicts, their share of the group and its 95% interval (Wilson); in the self-noise set, over pages.

| Set        | Pairs | Should match: failed, none allowed | Should fail: passed, none allowed | Should match: failed, 0.1% allowed | Should fail: passed, 0.1% allowed |
| ---------- | ----- | ---------------------------------- | --------------------------------- | ---------------------------------- | --------------------------------- |
| design     | 98    | 15 (38%, 25–54%)                   | 0 (0%, 0–6%)                      | 12 (31%, 19–46%)                   | 2 (3%, 1–12%)                     |
| held-out   | 77    | 14 (52%, 34–69%)                   | 0 (0%, 0–7%)                      | 9 (33%, 19–52%)                    | 0 (0%, 0–7%)                      |
| self-noise | 45    | 0 (0%, 0–79%)                      | 0                                 | 0 (0%, 0–79%)                      | 0                                 |
| synthetic  | 19    | 4 (57%, 25–84%)                    | 1 (8%, 1–35%)                     | 0 (0%, 0–35%)                      | 1 (8%, 1–35%)                     |

## Reading the results

- Playwright's default misses every faint regression, 24 of 24 in each set, and a quarter to a
  third of the large ones. At threshold 0.2 pixelmatch passed the WebGL terrain lit from the
  opposite side, a card shadow turned red, a stronger overlay fill and darker contours on the 3D
  terrain, in all three browsers.
- Removed lines and text rendering: this package catches all six rendered line-removed pairs and
  all eight cases at every threshold and both tolerances, and so do exact bytes and looks-same.
  Playwright's default misses the chart's grid line in every browser at both scales, the dark
  divider, the change from subpixel to greyscale text and both dark-theme changes. The structural
  rule and ssim-cie94 miss the dimmed text on the dark panel. At 2× this package sets aside about
  half of the removed grid line's pixels (502 of 1,080 counted in Chromium) and still fails it; on
  the text cases it sets aside about four fifths of the changed pixels as anti-aliasing and shifts
  (633 of 2,889, 492 of 2,168) and still counts seven to ten times the 0.1% allowance.
- This package catches every faint regression at ΔE00 2.3 and below, in both sets and at both
  tolerances, the GIS scenes included. Exact bytes and looks-same do too, but fail far more pairs
  that should match. ssim-cie94 misses three: the faint SVG change below.
- Shift tolerance cuts false failures without missing anything. At ΔE00 1.5 with 0.1% allowed,
  pairs that should match but fail drop from 6 to 2 on the design set and from 4 to 1 on the
  held-out set.
- What still fails at the default with 0.1% allowed: a WebKit artefact from Playwright's fixtures;
  two large regressions of a few pixels, which fall under the allowance; most sub-pixel shifts;
  and the 2D map through the GPU against the software rasteriser, with 953 changed pixels (1.5%)
  at 1× and 10,034 (3.9%) at 2×. Those lie along the seams between basemap tiles, which the two
  rasterisers blend differently, and along the edges of the thick tracks: hairlines nobody
  would notice, though they reach ΔE00 28. Playwright's default passes this pair; ssim-cie94 and
  the structural rule fail it too. The 3D view through the GPU passes (2 and 46 pixels).
- The structural rule passes more rendering noise but hides faint changes. It misses the faint SVG
  regression, a stroke colour nudged, in all three browsers on both sets: a uniform change keeps
  the structure, so SSIM calls it noise. That is the failure this package exists to prevent, so
  the rule stays an experiment.
- Sub-pixel shifts are mostly unsolved. Shift tolerance passes text and SVG moved at 2× (0–4
  pixels), but the map, the chart and the 3D camera moved 0.3 px leave 160–560 changed pixels at
  1× and 600–5,600 at 2×, and text at 1× leaves 325–438.
- In the synthetic set, the faint overlay change, two or three levels per channel and nothing
  moved, is missed by pixelmatch at every threshold and by looks-same, and caught by this package
  at ΔE00 2 and below at both allowances. At ΔE00 2.3 it is caught by a single pixel with none
  allowed, and missed with 0.1% allowed. Its control, the same scene panned 0.3 px, passes at
  0.1%. The other five pairs should match: the terrain and the bilinear pair pass at both
  allowances; the moved label, the taller label box and the overlay through two rasterisers fail
  with none allowed and pass at 0.1% (see the roadmap's known gaps).

## Changes since 0.1.0

Three changes to the noise detection, each judged on these pairs before it was adopted:

- **Shift tolerance is one box rule at three sizes.** A move of under a pixel changes a box's total
  colour by no more than moving the box a whole pixel would. So at a changed pixel one image's box
  total must lie within the range of the other's at the box and one pixel over, give or take
  rounding, over a 65×65 box, over a 5×5 box, and over the pixel alone, both ways round. The
  [design log](../design/shift-tolerance.md) has the reasoning and the variants tried.
- **Rounding is its own class**: while shift tolerance is on, a pixel within one level in every
  channel is not counted.
- **Anti-aliasing detection requires the flat side of a slope to keep its colour**, give or take a
  level.

Against 0.1.0, at the default threshold: in the synthetic set the faint overlay change, 0 counted
pixels with 0.1.0, now has 21,348. Some pairs that should match count more: the 2D map through the
GPU, from 894 to 953 at 1× and from 5,067 to 10,034 at 2×, which already failed; the CSS effects
page through the GPU, from 3 to 8 at 1× and from 48 to 85 at 2×, still within 0.1%. Times are in
[speed.md](speed.md).

These rules were measured on the held-out set while being developed, so for them it is no longer
unseen.

The benchmark's own gaps (one platform, labels by construction, small counts) and what to try
next are in the [roadmap](../roadmap.md).

## References

- E. B. Wilson (1927). Probable inference, the law of succession, and statistical inference.
  _Journal of the American Statistical Association_ 22(158).
- R. G. Newcombe (1998). Two-sided confidence intervals for the single proportion: comparison of
  seven methods. _Statistics in Medicine_ 17(8). The intervals here are its method 3, checked
  against its published values in `test/bench/stats.test.ts`.
