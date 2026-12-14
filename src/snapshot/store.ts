import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Artifact, SnapshotStore } from './ports.js';

/** @internal */
export interface SnapshotPaths {
  /** The baseline, where `testInfo.snapshotPath(name, { kind: 'screenshot' })` puts it. */
  readonly baseline: string;
  /** Path prefix for this run's images, in the test's output directory. */
  readonly outputPrefix: string;
  /** Prefix for attachment names. Playwright's report pairs `<name>-expected` with `<name>-actual`. */
  readonly attachmentName: string;
}

/** @internal */
export type Attach = (name: string, path: string) => Promise<void>;

async function write(path: string, data: Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * Keeps baselines and run images on disk, as `toHaveScreenshot` does.
 * @internal
 */
export class FileSnapshotStore implements SnapshotStore {
  constructor(
    private readonly paths: SnapshotPaths,
    private readonly attach: Attach,
  ) {}

  get location(): string {
    return this.paths.baseline;
  }

  async readBaseline(): Promise<Buffer | null> {
    try {
      return await readFile(this.paths.baseline);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async writeBaseline(png: Buffer): Promise<void> {
    await write(this.paths.baseline, png);
  }

  async record(artifact: Artifact, png: Buffer): Promise<void> {
    // The expected image is the baseline file itself, which holds `png`; the others are written
    // beside the test's output.
    const path =
      artifact === 'expected' ? this.paths.baseline : `${this.paths.outputPrefix}-${artifact}.png`;
    if (artifact !== 'expected') await write(path, png);
    await this.attach(`${this.paths.attachmentName}-${artifact}.png`, path);
  }
}
