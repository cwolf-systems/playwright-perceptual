# Design log: spatial filtering before the colour difference

The first of the roadmap's directions: filter both images by the eye's contrast sensitivity at a
stated viewing distance, so that detail too fine to resolve stops counting. This page was written
and committed before the judge was run with the filter. The sections up to "Results" are the
pre-registration and are not edited after the run; the results are added below them.

## What is built

An option of the perceptual comparator, off by default:

```ts
compareImages(expected, actual, { spatialFilter: { pixelsPerDegree: 67, model: 's-cielab' } });
```

A pixel past `maxDeltaE` that is not set aside as rounding, anti-aliasing or a shift is set aside
as **too fine to see** when the two images, each filtered, differ there by no more than
`maxDeltaE`. The filter can only take pixels out of the count, never add one: a pixel whose bytes
are equal is never compared, as today. Both images are filtered alike; the filtered colour of a
pixel depends on its neighbours within the filter's reach, and the image's edge is extended by
repeating its outermost pixels, as FLIP does.

Two models, each from its published reference:

- **S-CIELAB** (Zhang and Wandell, 1997). sRGB to linear light to CIE XYZ (D65), then to the
  three opponent channels of Poirson and Wandell, with the matrix of the S-CIELAB code for the CIE
  1931 observer. Each channel is filtered by a sum of Gaussians `w·exp(−(x² + y²)/s²)`, with the
  spreads `s` in degrees and the weights of the paper's table, the weights of each channel
  normalised to sum to 1 as Johnson and Fairchild (2003) print them:

  | Channel     | Weights                      | Spreads (degrees)    |
  | ----------- | ---------------------------- | -------------------- |
  | Luminance   | 1.00327, 0.114416, −0.117686 | 0.0283, 0.133, 4.336 |
  | Red–green   | 0.616725, 0.383275           | 0.0392, 0.494        |
  | Blue–yellow | 0.567885, 0.432115           | 0.0536, 0.386        |

  Each Gaussian is normalised to sum to 1 over its support. The support is one degree across, as
  in the reference code's separable filters (`separableFilters.m`: `2⌈ppd/2⌉ − 1` pixels wide), and a Gaussian is cut off sooner, at three standard
  deviations, where that is narrower. The filtered channels go back to XYZ and to CIELAB, unclamped
  as in S-CIELAB, and the difference is the comparator's own, CIEDE2000 by default, as Johnson and
  Fairchild pair them. The reference code's spreads are written as full widths at half maximum
  (0.05, 0.225, 7.0; 0.0685, 0.826; 0.0920, 0.6451): divided by 2.355 they give standard deviations
  within 6.1% of the paper's `s/√2`, so the two forms are the same filter.

- **FLIP-style** (Andersson et al., 2020), the colour pipeline of LDR-FLIP without its feature
  term. sRGB to linear light to XYZ to YCxCz, each channel filtered by FLIP's contrast sensitivity
  functions `a₁√(π/b₁)·exp(−π²r²/b₁) + a₂√(π/b₂)·exp(−π²r²/b₂)`, r in degrees (achromatic
  a₁ 1, b₁ 0.0047; red–green a₁ 1, b₁ 0.0053; blue–yellow a₁ 34.1, b₁ 0.04, a₂ 13.5, b₂ 0.025),
  each normalised to sum to 1, over FLIP's radius, `⌈3·√(0.04/(2π²))·pixelsPerDegree⌉`, and cut
  off at three standard deviations where that is narrower. Then back to linear RGB, clamped to
  [0, 1] as FLIP does, to CIELAB, the Hunt adjustment (a and b scaled by L/100), and HyAB
  (Abasi et al., 2020): |ΔL| plus the distance in the adjusted a, b plane. `maxDeltaE` is compared
  with that distance directly. Left out: FLIP's edge and point feature term and its remapping of
  the colour error to [0, 1], which give FLIP's own scale rather than a threshold in ΔE units; the
  feature term, which counts edges and points that differ, is noted below as untested.

Both use this package's sRGB matrix and D65 white, not FLIP's slightly different constants. The
filter is computed once per tile of each image, as the shift detector's tables are, and only for
tiles where a pixel reaches it.

## Target cases

What the filter is for, from the roadmap's known gaps 1 and 2:

- the sub-pixel shift pairs: text, SVG, the chart, the 2D map and the 3D camera moved 0.25 to
  0.3 px, at 1× and 2× (15 each);
- the 2D map through Chromium's GPU against its software rasteriser, 953 counted pixels (1.5%) at
  1× and 10,034 (3.9%) at 2× at the defaults, and the other software-against-GPU pairs;
- hairlines along the seams between raster tiles and along the edges of thick strokes, which make
  up most of that map pair.

## Predictions, before the run

At 30 to 67 pixels per degree the luminance filter's narrow part has a standard deviation of 0.6
to 1.3 px. A high-contrast edge moved by 0.3 px still leaves a filtered difference of several ΔE00
units, so few of the text and map shifts should pass; faint hairlines and seams of a few ΔE00
should. At 90 and 120 the narrow part reaches 1.8 to 2.4 px, and the faint should-fail cases are
at risk: the dimmed text on the dark panel (ΔE00 4.2 on strokes one or two pixels wide) and the
grid line one pixel high (ΔE00 up to 9). The change from subpixel to greyscale anti-aliasing is
mostly colour fringes one pixel wide, which the chromatic filters, the widest, blur most: it is at
risk at every setting.

## Settings judged

Both models at 30, 45, 67, 90 and 120 pixels per degree: ten builds of the same commit, each with
one setting. 67 is FLIP's default (a 0.7 m wide 4K display seen from 0.7 m) and the primary
setting. For scale, a 1× screenshot shown at 1:1 on a desktop display of about 110 pixels per inch
seen from 60 cm is about 45 pixels per degree; a 2× screenshot shown at device resolution on the
same display is twice that.

## The falsifier

A setting **fails** if, against the build at its defaults judged in the same run of
`bench/judge.mjs` (labels frozen, `bench/judge-labels.json` unchanged), it loses any verdict, with
no changed pixels allowed or with 0.1% of the image, on any of:

- the twelve rendered line-removed pairs (`rendered/line removed/…`, `rendered 2×/line removed/…`);
- the eight cases (`synthetic/cases/…`): lines removed, text anti-aliasing and hinting, dark theme;
- the held-out set (every `rendered 2×/…` pair);

or if, on any of the judge's whole-frame speed cases that run on this machine (the bench picture at
1280×720, 1920×1080 and 3200×2000 fully changed, the textured drift of one to three levels and the
film grain of ±1 level, all 1346×819; the real captures are not on this machine), the median of 7
runs with the filter is more than 1.25 times the median without it. Speed is timed in one process
with `bench/speed-ab.mjs`, the same build with the option off and on, run by run in turn after a
warm-up, and only times from the same round are compared, as the round-2 ablation did.

Any other verdict lost (the design set, the synthetic set, the self-noise pairs) is reported. It
does not fail the setting by this test, but a setting that loses a correct verdict is not adopted
as a default (CONTRIBUTING.md).

## What happens with the result

The results are reported per set and per group, with the Wilson intervals of the accuracy tables,
for every setting, whichever way they fall, with the pairs gained and lost by name, and the speed
ratios. If any setting survives, the option stays, opt-in, and the roadmap says which settings
survived and at what cost; making it a default would be a later change judged on its own. If none
survives, the option is not added to the public API: the code moves to `bench/experiments/`, and
this log and the roadmap record why.

## References

- S. Abasi, M. Amani Tehran, M. D. Fairchild (2020). Distance metrics for very large color
  differences. _Color Research & Application_ 45(2).
- P. Andersson, J. Nilsson, T. Akenine-Möller, M. Oskarsson, K. Åström, M. D. Fairchild (2020).
  FLIP: A difference evaluator for alternating images. _Proceedings of the ACM on Computer
  Graphics and Interactive Techniques_ 3(2). Constants from its reference implementation,
  github.com/NVlabs/flip (BSD-3-Clause), read 2026-12-22.
- G. M. Johnson, M. D. Fairchild (2003). A top down description of S-CIELAB and CIEDE2000. _Color
  Research & Application_ 28(6).
- A. B. Poirson, B. A. Wandell (1993). Appearance of colored patterns: pattern–color separability.
  _Journal of the Optical Society of America A_ 10(12).
- X. Zhang, B. A. Wandell (1997). A spatial extension of CIELAB for digital color-image
  reproduction. _Journal of the Society for Information Display_ 5(1). Filter code as distributed
  in ISETCam, github.com/ISET/isetcam, `metrics/scielab/` (MIT), read 2026-12-22.
