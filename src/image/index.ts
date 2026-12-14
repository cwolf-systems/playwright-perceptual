// What other modules may import from image/. The public part is named again in ../core.ts; the
// rest is shared inside the package only.

export { isAntialiased } from './antialiasing.js';
export { decodePng } from './png.js';
export { createShiftDetector, isShifted } from './shift.js';
export type { NoiseDetector, Pixels, RgbaImage } from './types.js';

// Not public: shared with the modules above, tagged so the published types leave it out.
/** @internal */
export { isAntialiasedEitherWay } from './antialiasing.js';
/** @internal */
export { encodePng } from './png.js';
/** @internal */
export { assertRgbaImage, Raster } from './raster.js';
