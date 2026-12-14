// What other modules may import from snapshot/. The public part is named again in ../core.ts; the
// rest is shared inside the package only.

export { matchSnapshot, type MatchRequest, type MatchResult } from './match.js';
export type { Artifact, ScreenshotSource, SnapshotStore } from './ports.js';
export type { Timeout, Tolerance, UpdateMode } from './types.js';

// Not public: shared with the modules above, tagged so the published types leave it out.
/** @internal */
export { expectDifference } from './match.js';
/** @internal */
export { updateModeOf } from './policy.js';
/** @internal */
export { FileSnapshotStore } from './store.js';
/** @internal */
export { allowedDiffPixels, validateTolerance } from './tolerance.js';
