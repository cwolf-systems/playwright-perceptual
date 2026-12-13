// What other modules may import from image/. The public part is named again in ../core.ts; the
// rest is shared inside the package only.

export { isAntialiased } from './antialiasing.js';
export { decodePng } from './png.js';
export { createShiftDetector, isShifted } from './shift.js';
export type { NoiseDetector, Pixels, RgbaImage } from './types.js';

// Not public: for the other modules.
export { isAntialiasedEitherWay } from './antialiasing.js';
export { encodePng } from './png.js';
export { assertRgbaImage, Raster } from './raster.js';
