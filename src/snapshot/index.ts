// What other modules may import from snapshot/. The public part is named again in ../core.ts; the
// rest is shared inside the package only.

export { matchSnapshot, type MatchRequest, type MatchResult } from './match.js';
export type { Artifact, ScreenshotSource, SnapshotStore } from './ports.js';
export type { Tolerance, UpdateMode } from './types.js';

// Not public: for the other modules.
export { expectDifference } from './match.js';
export { updateModeOf } from './policy.js';
export { FileSnapshotStore } from './store.js';
export { allowedDiffPixels, validateTolerance } from './tolerance.js';
