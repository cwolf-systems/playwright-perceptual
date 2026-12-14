import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compile, ROOT } from './program.js';
import { declarationViolations, shapeViolations, tagViolations } from './tags.js';

// The @internal tags and the declarations the build publishes from them. Each probe replaces or
// adds one file of src/ for the check alone; they sit in different files, so one compiled
// program holds them all and each probe's findings are those in its file.

const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

/** `file`'s text with `before` replaced by `after`, which must be there once. */
function edit(file: string, before: string, after: string): string {
  const text = read(file);
  if (text.split(before).length !== 2) throw new Error(`${file} lacks one ${before}`);
  return text.replace(before, after);
}

type Probe = readonly [title: string, file: string, text: string, finding: string];

const TAG_PROBES: readonly Probe[] = [
  [
    'a plain comment naming the tag in core.ts',
    'src/core.ts',
    edit('src/core.ts', '// Colour: CIEDE2000', '// Not @internal.\n// Colour: CIEDE2000'),
    '@internal outside a tag',
  ],
  [
    'a /** */ tag above a public statement in index.ts',
    'src/index.ts',
    edit(
      'src/index.ts',
      'export { createPerceptualMatchers',
      '/** @internal */\nexport { createPerceptualMatchers',
    ),
    '@internal outside a tag',
  ],
  [
    'a /* */ block with the tag above a public type',
    'src/compare/types.ts',
    edit(
      'src/compare/types.ts',
      'export interface PixelBox',
      '/*\n * @internal\n */\nexport interface PixelBox',
    ),
    '@internal outside a tag',
  ],
  [
    'a tag on a member of a public type',
    'src/snapshot/ports.ts',
    edit(
      'src/snapshot/ports.ts',
      '  readonly timeoutMs: number;',
      '  /** @internal */\n  readonly timeoutMs: number;',
    ),
    '@internal outside a tag',
  ],
  [
    'a tag sharing its line with text',
    'src/image/png.ts',
    edit(
      'src/image/png.ts',
      '/** @internal */\nexport function encodePng',
      '/** Encodes a PNG. @internal */\nexport function encodePng',
    ),
    'put @internal on its own line',
  ],
  [
    'an export that is not public, untagged',
    'src/color/rgb.ts',
    edit('src/color/rgb.ts', '/** @internal */\nexport const pack', 'export const pack'),
    'pack is not public: tag it',
  ],
  [
    'a public export, tagged',
    'src/errors.ts',
    edit(
      'src/errors.ts',
      'export abstract class PerceptualError',
      '/** @internal */\nexport abstract class PerceptualError',
    ),
    'PerceptualError is public but tagged @internal',
  ],
  [
    'a public and an internal name in one statement',
    'src/snapshot/index.ts',
    edit(
      'src/snapshot/index.ts',
      "/** @internal */\nexport { expectDifference } from './match.js';\n",
      '',
    ).replace(
      "export { matchSnapshot, type MatchRequest, type MatchResult } from './match.js';",
      "export { matchSnapshot, expectDifference, type MatchRequest, type MatchResult } from './match.js';",
    ),
    'public and internal names share one statement',
  ],
];

const SHAPE_PROBES: readonly Probe[] = [
  [
    'an export list in a module file',
    'src/compare/listed.ts',
    'const helper = 1;\nexport { helper };\n',
    'export each name on its declaration',
  ],
  [
    'export default',
    'src/compare/defaulted.ts',
    'export default function helper(): number {\n  return 1;\n}\n',
    'no export default',
  ],
  [
    'a declaration in an index.ts',
    'src/color/index.ts',
    `${read('src/color/index.ts')}export const extra = 1;\n`,
    'only re-exports',
  ],
];

describe('the @internal tags', { timeout: 30_000 }, () => {
  it('mark every export that core.ts and index.ts do not make public, and nothing else', () => {
    const compiled = compile();
    expect(shapeViolations(compiled)).toEqual([]);
    expect(tagViolations(compiled)).toEqual([]);
  });

  const probed = compile(
    Object.fromEntries([...TAG_PROBES, ...SHAPE_PROBES].map(([, file, text]) => [file, text])),
  );
  const tags = tagViolations(probed);
  const shapes = shapeViolations(probed);
  const at = (found: string[], file: string): string[] =>
    found.filter((finding) => finding.startsWith(`${file}:`));

  it.each(TAG_PROBES)('refuse %s', (_title, file, _text, finding) => {
    expect(at(tags, file)).toEqual([expect.stringContaining(finding)]);
  });

  it.each(SHAPE_PROBES)(
    'rely on files that export one way: refused, %s',
    (_title, file, _text, finding) => {
      expect(at(shapes, file)).toEqual([expect.stringContaining(finding)]);
    },
  );
});

// Each check emits and compiles the declarations of all of src/.
describe('the declarations the build publishes', { timeout: 30_000 }, () => {
  it('compile on their own, with what is tagged stripped', () => {
    expect(declarationViolations()).toEqual([]);
  });

  it('refuse a public type that refers to an internal one', () => {
    const found = declarationViolations({
      'src/compare/types.ts': edit(
        'src/compare/types.ts',
        'export interface Peak {\n',
        'export interface Peak {\n  readonly raster?: Raster;\n',
      ).replace(
        "import type { NoiseDetector, RgbaImage } from '../image/index.js';",
        "import type { NoiseDetector, Raster, RgbaImage } from '../image/index.js';",
      ),
    });
    expect(found).toEqual([
      expect.stringMatching(/^src\/compare\/types\.ts, as published: .*'Raster'.*make it public/),
    ]);
  });
});
