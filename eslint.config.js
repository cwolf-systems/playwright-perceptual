import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { modules } from './tools/modules.mjs';

const PLAYWRIGHT = {
  name: '@playwright/test',
  message: 'Only src/matchers/env.ts imports @playwright/test at run time.',
  allowTypeImports: true,
};

// createRequire would load any module, out of sight of the import rules.
const NO_REQUIRE = ['node:module', 'module'].map((name) => ({
  name,
  message: 'src/ imports statically: no createRequire.',
}));

const SELF = {
  regex: '^@cwolf-systems/playwright-perceptual(/|$)',
  message: "Import from inside src/ by a relative path, not through the package's own name.",
};

// What test/architecture/ checks on resolved paths, matched here on the import's text so the
// message comes where the mistake is made: a module imports only modules in lower layers, a
// folder module only through its index.ts, and no file imports its own module's index.ts. From
// a folder module, one '../' or more leads up to src/, however deep the importing file is; from a
// file in src/ itself, './' does.

function importRules(module, { playwright }) {
  const UP = module.folder ? '^(\\./)?(\\.\\./)+' : '^\\./';
  const lower = modules.filter((other) => other.layer < module.layer).map((other) => other.name);
  const patterns = modules.flatMap((other) => {
    if (other === module) return [];
    if (other.layer >= module.layer) {
      return {
        regex: `${UP}${other.name}(/|\\.js$)`,
        message: `${module.name} (layer ${module.layer}) imports only lower layers: ${lower.join(', ') || 'none'}. See tools/modules.json.`,
      };
    }
    if (!other.folder) return [];
    return {
      regex: `${UP}${other.name}/(?!index\\.js$)`,
      message: `Import ${other.name} through ${other.surface}, its surface for other modules.`,
    };
  });
  if (module.folder) {
    patterns.push({
      regex: `^(\\./|(\\.\\./)+${module.name}/)index\\.js$`,
      message: `Import the file in ${module.name}/ directly: its own index.ts would make a cycle.`,
    });
  }
  const paths = playwright ? [PLAYWRIGHT, ...NO_REQUIRE] : NO_REQUIRE;
  return ['error', { paths, patterns: [...patterns, SELF] }];
}

const layering = modules.map((module) => ({
  files: module.folder ? [`src/${module.name}/**/*.ts`] : [module.surface],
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
      // An import() would load what the layers don't allow, out of sight of the import rules.
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: 'src/ imports statically: no import().' },
      ],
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
