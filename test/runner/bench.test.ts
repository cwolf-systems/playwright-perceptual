import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The benchmark that drives the snapshot workflow through its public contract, run against the
// build (npm run test:runner builds first), so a change to that contract fails here rather than
// in a figure the docs cite.

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe('the pass benchmark', () => {
  it('runs against the build', () => {
    const result = spawnSync(process.execPath, ['bench/speed-pass.mjs'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('| 1920');
  });
});
