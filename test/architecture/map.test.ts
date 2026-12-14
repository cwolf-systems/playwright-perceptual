import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { modules } from '../../tools/modules.mjs';
import { named, ROOT } from './program.js';

// tools/modules.json lists the modules in src/ by layer. These tests hold the list to src/; the
// imports between modules are checked in imports.test.ts.

describe('the module map', () => {
  it('lists every folder and file in src/, and nothing else', () => {
    const entries = readdirSync(join(ROOT, 'src')).map((entry) => entry.replace(/\.ts$/, ''));
    expect(modules.map((module) => module.name).sort()).toEqual(entries.sort());
  });

  it('finds each module its surface: index.ts for a folder, the file itself otherwise', () => {
    for (const module of modules) {
      expect(existsSync(join(ROOT, module.surface)), module.surface).toBe(true);
    }
  });

  it('puts the main entry point above everything, and ./core beside the matchers', () => {
    const index = named('index');
    for (const module of modules.filter((other) => other !== index)) {
      expect(module.layer, module.name).toBeLessThan(index.layer);
    }
    // Beside them, ./core cannot import them, so it never loads Playwright.
    expect(named('core').layer).toBe(named('matchers').layer);
  });
});
