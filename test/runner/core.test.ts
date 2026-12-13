import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A project with this package and its one dependency, pngjs, and without @playwright/test,
// outside this repository so that nothing resolves from its node_modules. The package is
// installed as npm would: its package.json and its built dist/ (npm run test:runner builds first).

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NAME = '@cwolf-systems/playwright-perceptual';

let work = '';

function run(code: string) {
  return spawnSync(process.execPath, ['--input-type=module', '--eval', code], {
    cwd: work,
    encoding: 'utf8',
  });
}

describe('a project without Playwright', () => {
  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'perceptual-core-'));
    const installed = join(work, 'node_modules', ...NAME.split('/'));
    mkdirSync(installed, { recursive: true });
    cpSync(join(ROOT, 'package.json'), join(installed, 'package.json'));
    cpSync(join(ROOT, 'dist'), join(installed, 'dist'), { recursive: true });
    cpSync(join(ROOT, 'node_modules', 'pngjs'), join(work, 'node_modules', 'pngjs'), {
      recursive: true,
    });
    writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'no-playwright' }));
  });

  afterAll(() => {
    rmSync(work, { recursive: true, force: true });
  });

  it('compares images through ./core', () => {
    const result = run(`
      import { compareImages, deltaE2000, PerceptualError } from '${NAME}/core';
      const grey = { data: new Uint8Array(16).fill(128), width: 2, height: 2 };
      const comparison = compareImages(grey, grey);
      if (comparison.differing !== 0) throw new Error('expected no change');
      if (typeof deltaE2000 !== 'function' || typeof PerceptualError !== 'function') {
        throw new Error('missing exports');
      }
      console.log('ok');
    `);
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe('ok');
  });

  it('needs Playwright for the main entry, which has the matchers', () => {
    const result = run(`await import('${NAME}');`);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('@playwright/test');
  });
});
