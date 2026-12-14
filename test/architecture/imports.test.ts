import { ESLint } from 'eslint';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importViolations } from './imports.js';
import { compile, ROOT } from './program.js';

// Every import in src/ resolved by the compiler and checked against tools/modules.json: a module
// imports only lower layers, a folder module only through its index.ts, no file its own module's
// index.ts, and nothing with import(). The probes are files added to src/ for the check alone,
// one for each way an import could slip past a check that reads only its text.

const DEEP = 'inside color: import it through src/color/index.ts';

const PROBES: readonly (readonly [title: string, file: string, code: string, problem: string])[] = [
  [
    'a deep import from a nested folder',
    'src/compare/nested/deep.ts',
    "export { luma } from '../../color/rgb.js';\n",
    `'../../color/rgb.js' is src/color/rgb.ts, ${DEEP}`,
  ],
  [
    'an upward import from a nested folder',
    'src/compare/nested/upward.ts',
    "export { matchSnapshot } from '../../snapshot/index.js';\n",
    'is snapshot (layer 3), and compare (layer 2) imports only lower layers',
  ],
  [
    "a path starting './..'",
    'src/compare/dot-dot.ts',
    "export { luma } from './../color/rgb.js';\n",
    DEEP,
  ],
  [
    'a path through src/',
    'src/compare/through-src.ts',
    "export { luma } from '../../src/color/rgb.js';\n",
    DEEP,
  ],
  [
    'a path that doubles back',
    'src/compare/doubles-back.ts',
    "export { luma } from '../compare/../color/rgb.js';\n",
    DEEP,
  ],
  [
    'a type-only deep import',
    'src/compare/type-only.ts',
    "import type { Lab } from '../color/types.js';\nexport type Colour = Lab;\n",
    DEEP,
  ],
  [
    "an import('...') type",
    'src/compare/import-type.ts',
    "export type Colour = import('../color/types.js').Lab;\n",
    DEEP,
  ],
  [
    'an import(), even through a surface',
    'src/compare/dynamic.ts',
    "export const load = (): Promise<unknown> => import('../color/index.js');\n",
    'is an import(): src/ imports statically',
  ],
  [
    'createRequire',
    'src/compare/required.ts',
    "import { createRequire } from 'node:module';\nexport const load = createRequire(import.meta.url);\n",
    'offers createRequire',
  ],
  [
    "the package's own name",
    'src/compare/self.ts',
    "export { compareImages } from '@cwolf-systems/playwright-perceptual/core';\n",
    'is core (layer 4), and compare (layer 2) imports only lower layers',
  ],
  [
    "the module's own index.ts",
    'src/compare/own-index.ts',
    "export { compareImages } from './index.js';\n",
    "is compare's own index.ts, which makes a cycle",
  ],
  [
    "the module's own index.ts, by way of its folder",
    'src/compare/own-index-again.ts',
    "export { compareImages } from '../compare/index.js';\n",
    "is compare's own index.ts, which makes a cycle",
  ],
  [
    'the matchers from ./core',
    'src/core.ts',
    readFileSync(join(ROOT, 'src', 'core.ts'), 'utf8') +
      "export { perceptualMatchers } from './matchers/index.js';\n",
    'is matchers (layer 4), and core (layer 4) imports only lower layers',
  ],
];

const ALLOWED: readonly (readonly [file: string, code: string])[] = [
  ['src/compare/through-surface.ts', "export { luma } from '../color/index.js';\n"],
  ['src/compare/nested/through-surface.ts', "export { luma } from '../../color/index.js';\n"],
  ['src/compare/same-module.ts', "export { Histogram } from './histogram.js';\n"],
];

// Each check compiles all of src/.
describe('imports in src/', { timeout: 30_000 }, () => {
  it('keep to the layers, each through its surface', () => {
    expect(importViolations(compile())).toEqual([]);
  });

  const probed = importViolations(
    compile(
      Object.fromEntries([...PROBES.map(([, file, code]) => [file, code] as const), ...ALLOWED]),
    ),
  );
  const at = (file: string): string[] =>
    probed.filter((violation) => violation.startsWith(`${file}:`));

  it.each(PROBES)('are refused: %s', (_title, file, _code, problem) => {
    expect(at(file)).toEqual([expect.stringContaining(problem)]);
  });

  it.each(ALLOWED)('are allowed: %s', (file) => {
    expect(at(file)).toEqual([]);
  });
});

describe('the lint rules generated from the map', () => {
  // The same rules on an import's text, so the message comes where the mistake is made. Only
  // these two rules, without type information, which they don't need: typescript-eslint's typed
  // parsing reads the file from disk rather than the given text when CI is set.
  const eslint = new ESLint({
    cwd: ROOT,
    ruleFilter: ({ ruleId }) =>
      ruleId === '@typescript-eslint/no-restricted-imports' || ruleId === 'no-restricted-syntax',
    overrideConfig: { languageOptions: { parserOptions: { project: false } } },
  });

  async function messages(file: string, code: string): Promise<string[]> {
    const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
    return (result?.messages ?? []).map((message) => message.message);
  }

  it.each([
    ['src/compare/x.ts', "export { luma } from '../color/rgb.js';\n", 'through src/color/index.ts'],
    [
      'src/compare/nested/x.ts',
      "export { luma } from '../../color/rgb.js';\n",
      'through src/color/index.ts',
    ],
    [
      'src/compare/x.ts',
      "export { matchSnapshot } from '../snapshot/index.js';\n",
      'compare (layer 2) imports only lower layers: color, errors, image',
    ],
    [
      'src/core.ts',
      "export { perceptualMatchers } from './matchers/index.js';\n",
      'core (layer 4) imports only lower layers',
    ],
    ['src/compare/x.ts', "export { compareImages } from './index.js';\n", 'would make a cycle'],
    ['src/compare/x.ts', "export const load = () => import('../color/index.js');\n", 'no import()'],
    ['src/compare/x.ts', "export { createRequire } from 'node:module';\n", 'no createRequire'],
    [
      'src/compare/x.ts',
      "export { compareImages } from '@cwolf-systems/playwright-perceptual/core';\n",
      "not through the package's own name",
    ],
  ])('name the fix in %s for %s', async (file, code, message) => {
    expect(await messages(file, code)).toEqual([expect.stringContaining(message)]);
  });

  it("allow an import through a lower module's surface", async () => {
    const found = await messages('src/compare/x.ts', "export { luma } from '../color/index.js';\n");
    expect(found).toEqual([]);
  });
});
