// What the snapshot workflow needs from outside it. Adapters, such as the file store, implement
// these; the workflow and the policy depend only on them.

/** Produces screenshots, and how long to wait for them to stop changing. */
export interface ScreenshotSource {
  /** Takes a screenshot within `timeoutMs`, which is Infinity for no limit. */
  capture(timeoutMs: number): Promise<Buffer>;
  /** Infinity waits as long as it takes. */
  readonly timeoutMs: number;
}

/** Images a failed or updated comparison leaves behind for the report. */
export type Artifact = 'expected' | 'actual' | 'diff';

/** Where baselines are kept and where a run's images go. Every method may be asynchronous. */
export interface SnapshotStore {
  /** Names the baseline in messages, usually its path. */
  readonly location: string;
  /** The baseline's PNG bytes, or null if there is none. */
  readBaseline(): Promise<Buffer | null>;
  writeBaseline(png: Buffer): Promise<void>;
  /**
   * Keeps an image from this run and attaches it to the report. For `'expected'`, `png` is the
   * baseline as the run leaves it, which a store that holds the baseline may attach instead.
   */
  record(artifact: Artifact, png: Buffer): Promise<void>;
}
