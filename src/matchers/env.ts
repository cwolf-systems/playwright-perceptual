import { test } from '@playwright/test';
import {
  FileSnapshotStore,
  updateModeOf,
  type SnapshotStore,
  type UpdateMode,
} from '../snapshot/index.js';

/**
 * What a screenshot assertion takes from the running test.
 * @internal
 */
export interface Env {
  readonly store: SnapshotStore;
  /** The update mode, as this Playwright release means it. */
  readonly mode: UpdateMode;
  /** Says that a baseline was written by an update. */
  readonly announce: (message: string) => void;
}

const PNG_EXTENSION = /\.png$/i;

/**
 * The running test's baseline store and update mode for the screenshot `name`, with or without
 * `.png`. The only place this package calls Playwright at run time.
 * @internal
 */
export function envFromTestInfo(name: string): Env {
  const testInfo = test.info();
  const stem = name.replace(PNG_EXTENSION, '');
  return {
    store: new FileSnapshotStore(
      {
        baseline: testInfo.snapshotPath(`${stem}.png`, { kind: 'screenshot' }),
        outputPrefix: testInfo.outputPath(stem),
        attachmentName: stem,
      },
      (attachment, path) => testInfo.attach(attachment, { path, contentType: 'image/png' }),
    ),
    mode: updateModeOf(testInfo.config.updateSnapshots, testInfo.config.version),
    // Playwright announces regenerated snapshots on the console.
    announce: (message) => {
      console.log(message);
    },
  };
}
