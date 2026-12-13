import { ESLint } from 'eslint';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// tools/modules.json lists every module in src/ with its layer and its surface, and
// eslint.config.js turns it into import rules. These tests hold the list to src/, and check that
// the rules it generates reject what they should.

interface Module {
  readonly name: string;
  readonly layer: number;
  readonly surface: string;
  readonly role: string;
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');
const { modules } = JSON.parse(readFileSync(join(ROOT, 'tools', 'modules.json'), 'utf8')) as {
  modules: Module[];
};
const named = (name: string): Module => {
  const module = modules.find((m) => m.name === name);
  if (!module) throw new Error(`no module ${name} in tools/modules.json`);
  return module;
};

describe('the module map', () => {
  it('lists every folder and file in src/, and nothing else', () => {
    const entries = readdirSync(SRC).map((entry) => entry.replace(/\.ts$/, ''));
    expect(modules.map((module) => module.name).sort()).toEqual(entries.sort());
  });

  it('gives each module its surface: index.ts for a folder, the file itself otherwise', () => {
    for (const module of modules) {
      const folder = join(SRC, module.name);
      const surface =
        existsSync(folder) && statSync(folder).isDirectory()
          ? `src/${module.name}/index.ts`
          : `src/${module.name}.ts`;
      expect(module.surface, module.name).toBe(surface);
      expect(existsSync(join(ROOT, surface)), surface).toBe(true);
    }
  });

  it('lists modules lowest layer first', () => {
    const layers = modules.map((module) => module.layer);
    expect(layers).toEqual([...layers].sort((a, b) => a - b));
  });

  it('puts the main entry point above everything, and ./core beside the matchers', () => {
    const index = named('index');
    for (const module of modules.filter((m) => m !== index)) {
      expect(module.layer, module.name).toBeLessThan(index.layer);
    }
    // Beside them, ./core cannot import them, so it never loads Playwright.
    expect(named('core').layer).toBe(named('matchers').layer);
  });
});

describe('the import rules generated from it', () => {
  // Only the import rule, without type information: it needs none, and typescript-eslint's
  // typed parsing reads the file from disk rather than the given text when CI is set.
  const eslint = new ESLint({
    cwd: ROOT,
    ruleFilter: ({ ruleId }) => ruleId === '@typescript-eslint/no-restricted-imports',
    overrideConfig: { languageOptions: { parserOptions: { project: false } } },
  });

  async function restricted(file: string, code: string): Promise<string[]> {
    const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
    return (result?.messages ?? []).map((message) => message.message);
  }

  it("reject an import of another module's file, naming its surface", async () => {
    const messages = await restricted(
      'src/compare/diff-image.ts',
      "import { luma } from '../color/rgb.js';\nexport const grey = luma(0);\n",
    );
    expect(messages).toEqual([expect.stringContaining('through src/color/index.ts')]);
  });

  it('reject an import of a module in the same or a higher layer', async () => {
    const messages = await restricted(
      'src/compare/diff-image.ts',
      "import { matchSnapshot } from '../snapshot/index.js';\nexport const match = matchSnapshot;\n",
    );
    expect(messages).toEqual([expect.stringContaining('compare (layer 2) imports only lower')]);
  });

  it('keep the matchers out of ./core', async () => {
    const messages = await restricted(
      'src/core.ts',
      "export { perceptualMatchers } from './matchers/index.js';\n",
    );
    expect(messages).toEqual([expect.stringContaining('core (layer 4) imports only lower')]);
  });

  it("allow an import through a lower module's surface", async () => {
    const messages = await restricted(
      'src/compare/diff-image.ts',
      "import { luma } from '../color/index.js';\nexport const grey = luma(0);\n",
    );
    expect(messages).toEqual([]);
  });
});
