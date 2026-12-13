import js from '@eslint/js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import tseslint from 'typescript-eslint';

// Every module in src/ with its layer and its surface, the file other modules import it through.
const { modules } = JSON.parse(
  readFileSync(join(import.meta.dirname, 'tools', 'modules.json'), 'utf8'),
);

const inFolder = (module) => module.surface.endsWith('/index.ts');

const PLAYWRIGHT = {
  name: '@playwright/test',
  message: 'Only src/matchers/env.ts imports @playwright/test at run time.',
  allowTypeImports: true,
};

// A module imports only modules in lower layers, and a folder module only through its index.ts.
// Imports in src/ are relative: '../x/' from a folder module, './x/' from a file in src/ itself.
function importRules(module, { playwright }) {
  const from = inFolder(module) ? '\\.\\./' : '\\./';
  const patterns = modules.flatMap((other) => {
    if (other === module) return [];
    if (other.layer >= module.layer) {
      const lower = modules.filter((m) => m.layer < module.layer).map((m) => m.name);
      return {
        regex: `^${from}${other.name}(/|\\.js$)`,
        message: `${module.name} (layer ${module.layer}) imports only lower layers: ${lower.join(', ') || 'none'}. See tools/modules.json.`,
      };
    }
    if (!inFolder(other)) return [];
    return {
      regex: `^${from}${other.name}/(?!index\\.js$)`,
      message: `Import ${other.name} through ${other.surface}, its surface for other modules.`,
    };
  });
  return ['error', { paths: playwright ? [PLAYWRIGHT] : [], patterns }];
}

const layering = modules.map((module) => ({
  files: inFolder(module) ? [`src/${module.name}/**/*.ts`] : [module.surface],
  rules: { '@typescript-eslint/no-restricted-imports': importRules(module, { playwright: true }) },
}));

export default tseslint.config(
  { ignores: ['dist/**', 'test-results/**', 'bench/data/**', 'bench/results/**'] },
  js.configs.recommended,
  {
    files: ['bench/**/*.mjs', 'tools/**/*.mjs'],
    languageOptions: {
      globals: { Buffer: 'readonly', console: 'readonly', fetch: 'readonly', process: 'readonly' },
    },
  },
  {
    files: ['**/*.ts'],
    extends: [...tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { project: ['./tsconfig.json'], tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // Typed-array reads after a bounds check.
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // The public surface states its types rather than leaving them to inference.
    files: ['src/**/*.ts'],
    rules: {
      '@typescript-eslint/explicit-module-boundary-types': 'error',
    },
  },
  // The layers, and Playwright: only matchers/env.ts loads it at run time, so ./core never does;
  // types are free.
  ...layering,
  {
    files: ['src/matchers/env.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': importRules(
        modules.find((module) => module.name === 'matchers'),
        { playwright: false },
      ),
    },
  },
);
