import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { advice, check, CONFIGS, prepare } from '../tools/api-report.mjs';

// tools/api-report.mjs, with this repository's config for ./core, on small built entry points in
// a folder of their own: what CI's API check does with each kind of declaration it can meet.

let project = '';

/** A built package whose dist/ holds `files`, as `npm run build` would leave it. */
function build(files: Record<string, string>): void {
  mkdirSync(join(project, 'api'), { recursive: true });
  writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({ name: 'fixture', version: '0.0.0' }),
  );
  writeFileSync(
    join(project, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        module: 'nodenext',
        moduleResolution: 'nodenext',
        strict: true,
        types: [],
      },
      files: ['dist/core.d.ts'],
    }),
  );
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(project, 'dist', file)), { recursive: true });
    writeFileSync(join(project, 'dist', file), text);
  }
}

const run = (update: boolean) =>
  check(prepare(CONFIGS['./core'], project), { update, quiet: true });

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'perceptual-api-'));
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true });
});

// Each run starts API Extractor and its compiler, a few seconds under a loaded test run.
describe('the API check', { timeout: 30_000 }, () => {
  it('writes a report when updating, then passes it, and fails once the API changes', () => {
    build({ 'core.d.ts': 'export interface Peak {\n    readonly x: number;\n}\n' });
    expect(run(true).outcome).toBe('ok');
    expect(readFileSync(join(project, 'api', 'core.api.md'), 'utf8')).toContain('interface Peak');
    expect(run(false).outcome).toBe('ok');

    build({ 'core.d.ts': 'export interface Peak {\n    readonly x: string;\n}\n' });
    expect(run(false).outcome).toBe('changed');
  });

  it('fails a public type that refers to one the entry point does not export, even updating', () => {
    // As the compiler emits a module with a declaration it doesn't export: with `export {}`.
    build({
      'core.d.ts': "export type { Peak } from './compare/types.js';\n",
      'compare/types.d.ts':
        'interface Hidden {\n    readonly x: number;\n}\n' +
        'export interface Peak {\n    readonly hidden: Hidden;\n}\nexport {};\n',
    });
    for (const update of [true, false]) {
      const outcome = run(update);
      expect(outcome.outcome).toBe('problems');
      expect(outcome.problems).toEqual([expect.stringContaining('ae-forgotten-export')]);
    }
    // Kept out of the report, so that the report can't carry it past the check.
    expect(readFileSync(join(project, 'api', 'core.api.md'), 'utf8')).not.toContain('Warning');
  });

  it('turns a crash on a name its module does not export into advice', () => {
    build({
      'core.d.ts': "export type { Peak } from './compare/types.js';\n",
      'compare/types.d.ts':
        "import type { Raster } from '../image/index.js';\n" +
        'export interface Peak {\n    readonly raster?: Raster;\n}\n',
      'image/index.d.ts': 'export {};\n',
    });
    const outcome = run(false);
    expect(outcome.outcome).toBe('crashed');
    expect(outcome.error).toContain('Raster');
    expect(advice('./core', 'api/core.api.md', outcome)).toContain(
      'refers to a name its module does not export',
    );
  });
});
