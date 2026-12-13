// Checks the API reports in api/, one per entry point, against the built declarations, and fails if
// either differs: a change to a public name or signature must update its report in the same pull
// request. With --update it rewrites the reports instead. `npm run api` builds first.

import { Extractor, ExtractorConfig } from '@microsoft/api-extractor';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CONFIGS = ['api-extractor.json', 'api-extractor.core.json'];
const update = process.argv.includes('--update');

let failed = false;
for (const name of CONFIGS) {
  const config = ExtractorConfig.loadFileAndPrepare(join(ROOT, 'api', name));
  const result = Extractor.invoke(config, { localBuild: update });
  if (!result.succeeded) failed = true;
}

if (failed) {
  console.error('\nAn API report differs from the build. If the change is intended, run');
  console.error('`npm run api -- --update`, commit the reports and add a CHANGELOG entry.');
  process.exitCode = 1;
}
