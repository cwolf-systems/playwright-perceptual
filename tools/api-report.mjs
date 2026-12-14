// Checks the API reports in api/, one per entry point, against the built declarations in dist/.
// It fails when a report differs from the build, so a change to a public name or signature
// updates its report in the same pull request, and when API Extractor finds a problem in the
// public API itself, such as a public type that refers to one its entry point doesn't export.
// With --update it rewrites the reports, and still fails on a problem: rewriting a report can't
// make one pass. It reads dist/, so `npm run build` first.

import { Extractor, ExtractorConfig } from '@microsoft/api-extractor';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** The configs, one per entry point, by the entry point's name. */
export const CONFIGS = {
  '.': join(ROOT, 'api', 'api-extractor.json'),
  './core': join(ROOT, 'api', 'api-extractor.core.json'),
};

/**
 * One of this repository's configs, prepared for API Extractor. `projectFolder` points it at
 * another folder with the same layout (dist/, api/, package.json), as the tests do.
 */
export function prepare(configPath, projectFolder) {
  const configObject = ExtractorConfig.loadFile(configPath);
  if (projectFolder === undefined) {
    return ExtractorConfig.prepare({
      configObject,
      configObjectFullPath: configPath,
      packageJsonFullPath: join(ROOT, 'package.json'),
    });
  }
  return ExtractorConfig.prepare({
    configObject: { ...configObject, projectFolder },
    configObjectFullPath: join(projectFolder, 'api-extractor.json'),
    packageJsonFullPath: join(projectFolder, 'package.json'),
  });
}

/**
 * Runs API Extractor on one prepared config and says how it went:
 * - `ok`: the report matches the build (or, updating, was written) and nothing is wrong;
 * - `changed`: the report differs from the build;
 * - `problems`: API Extractor, the compiler or TSDoc reported errors or warnings, in `problems`;
 * - `crashed`: API Extractor threw, with its message in `error`.
 * With `quiet`, nothing is printed.
 */
export function check(config, { update = false, quiet = false } = {}) {
  const problems = [];
  let result;
  try {
    result = Extractor.invoke(config, {
      localBuild: update,
      messageCallback: (message) => {
        // A console warning is about the report file itself, as when it differs from the build.
        const serious =
          message.logLevel === 'error' ||
          (message.logLevel === 'warning' && message.category !== 'console');
        if (serious) {
          problems.push(`${message.messageId}: ${message.text}`);
        }
        if (quiet) message.handled = true;
      },
    });
  } catch (error) {
    return {
      outcome: 'crashed',
      problems,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  if (problems.length > 0 || result.errorCount > 0) return { outcome: 'problems', problems };
  if (result.apiReportChanged && !update) return { outcome: 'changed', problems };
  return { outcome: 'ok', problems };
}

/** What to do about an outcome, for the entry point `entry` and its report `report`. */
export function advice(entry, report, outcome) {
  switch (outcome.outcome) {
    case 'ok':
      return '';
    case 'changed':
      return (
        `${report} differs from the build of ${entry}. If the change to the public API is ` +
        'intended, run `npm run api -- --update`, commit the report and add a CHANGELOG entry.'
      );
    case 'problems':
      return (
        `API Extractor found problems in the public API of ${entry}:\n` +
        outcome.problems.map((problem) => `  ${problem}`).join('\n') +
        '\nFix the declarations: updating the report does not clear these. ae-forgotten-export ' +
        'means a public declaration refers to a type its entry point does not export: name the ' +
        'type in src/core.ts or src/index.ts, or stop referring to it.'
      );
    case 'crashed':
      return (
        `API Extractor could not analyse ${entry}: ${outcome.error.split('\n')[0]}\n` +
        'This usually means a declaration in dist/ refers to a name its module does not export, ' +
        'for example one tagged @internal, which the build strips. `npm test` names the ' +
        'declaration (test/architecture/tags.test.ts).'
      );
  }
}

function main() {
  if (!existsSync(join(ROOT, 'dist', 'index.d.ts'))) {
    console.error('No build in dist/: run `npm run build` first.');
    process.exitCode = 1;
    return;
  }
  const update = process.argv.includes('--update');
  for (const [entry, configPath] of Object.entries(CONFIGS)) {
    const config = prepare(configPath);
    const outcome = check(config, { update });
    if (outcome.outcome !== 'ok') {
      console.error(`\n${advice(entry, config.reportFilePath.slice(ROOT.length + 1), outcome)}`);
      process.exitCode = 1;
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
