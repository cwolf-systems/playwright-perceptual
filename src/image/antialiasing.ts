import { blue, green, red, ROUNDING_LEVELS, withinLevels } from '../color/index.js';
import type { Pixels } from './types.js';

// Anti-aliasing detection after Vyšniauskas (2009), "Anti-aliased Pixel and Intensity Slope
// Detector": a pixel on a slope between a darker and a brighter neighbour, one of which sits in a
// flat area in both images. Rasterisers place such edge pixels differently.
//
// That flat neighbour must also keep its colour, give or take rounding. Placing an edge
// differently changes the slope, not the flat area beside it; a change of colour over a whole
// area, such as an overlay made more transparent, changes both.

/** Brightness in thousandths of a level, Rec. 601 weights: exact, and quick to compare. */
const brightness = (rgb: number): number => 299 * red(rgb) + 587 * green(rgb) + 114 * blue(rgb);

/** Neighbours of the same colour beyond which an area counts as flat. */
const FLAT_NEIGHBOURS = 2;

/**
 * Whether (x, y) is on the outermost row or column of `pixels`.
 * @internal
 */
export const onEdge = (pixels: Pixels, x: number, y: number): boolean =>
  x === 0 || y === 0 || x === pixels.width - 1 || y === pixels.height - 1;

/** An edge pixel counts one of its missing neighbours as the same colour. */
const edgeAllowance = (pixels: Pixels, x: number, y: number): number =>
  onEdge(pixels, x, y) ? 1 : 0;

function inFlatArea(pixels: Pixels, x: number, y: number): boolean {
  const own = pixels.rgbAt(x, y);
  let same = edgeAllowance(pixels, x, y);
  for (let ny = Math.max(0, y - 1); ny <= Math.min(pixels.height - 1, y + 1); ny++) {
    for (let nx = Math.max(0, x - 1); nx <= Math.min(pixels.width - 1, x + 1); nx++) {
      if ((nx !== x || ny !== y) && pixels.rgbAt(nx, ny) === own) {
        same++;
        if (same > FLAT_NEIGHBOURS) return true;
      }
    }
  }
  return false;
}

/** Whether pixel (x, y) of `image` looks like anti-aliasing, judged against `other`. */
export function isAntialiased(image: Pixels, other: Pixels, x: number, y: number): boolean {
  const own = brightness(image.rgbAt(x, y));
  let same = edgeAllowance(image, x, y);
  let darkest = 0;
  let brightest = 0;
  let darkX = 0;
  let darkY = 0;
  let brightX = 0;
  let brightY = 0;

  // Row by row, which decides between neighbours on equally steep slopes.
  for (let ny = Math.max(0, y - 1); ny <= Math.min(image.height - 1, y + 1); ny++) {
    for (let nx = Math.max(0, x - 1); nx <= Math.min(image.width - 1, x + 1); nx++) {
      if (nx === x && ny === y) continue;
      const delta = brightness(image.rgbAt(nx, ny)) - own;
      if (delta === 0) {
        if (++same > FLAT_NEIGHBOURS) return false;
      } else if (delta < darkest) {
        darkest = delta;
        darkX = nx;
        darkY = ny;
      } else if (delta > brightest) {
        brightest = delta;
        brightX = nx;
        brightY = ny;
      }
    }
  }
  if (darkest === 0 || brightest === 0) return false;

  return flatInBoth(image, other, darkX, darkY) || flatInBoth(image, other, brightX, brightY);
}

/**
 * Whether neighbour (x, y) kept its colour, give or take rounding, and sits in a flat area in both
 * images. Whether it kept its colour is checked first: it is the cheapest test.
 */
function flatInBoth(image: Pixels, other: Pixels, x: number, y: number): boolean {
  return (
    withinLevels(image.rgbAt(x, y), other.rgbAt(x, y), ROUNDING_LEVELS) &&
    inFlatArea(image, x, y) &&
    inFlatArea(other, x, y)
  );
}

/**
 * `isAntialiased` asked both ways round. Either way needs a neighbour that kept its colour, so
 * where none did, as across most of a real change, it is settled after one pass.
 * @internal
 */
export function isAntialiasedEitherWay(
  image: Pixels,
  other: Pixels,
  x: number,
  y: number,
): boolean {
  for (let ny = Math.max(0, y - 1); ny <= Math.min(image.height - 1, y + 1); ny++) {
    for (let nx = Math.max(0, x - 1); nx <= Math.min(image.width - 1, x + 1); nx++) {
      if (
        (nx !== x || ny !== y) &&
        withinLevels(image.rgbAt(nx, ny), other.rgbAt(nx, ny), ROUNDING_LEVELS)
      ) {
        return isAntialiased(image, other, x, y) || isAntialiased(other, image, x, y);
      }
    }
  }
  return false;
}
