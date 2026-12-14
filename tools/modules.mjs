// The modules in src/, from tools/modules.json, each with what follows from it: its layer (its
// place in the list), whether it is a folder, and its surface, the file other modules import it
// through. ESLint's import rules and the architecture tests both read the modules from here.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const { layers } = JSON.parse(readFileSync(join(ROOT, 'tools', 'modules.json'), 'utf8'));

export const modules = layers.flatMap((members, layer) =>
  members.map(({ name, role }) => {
    const path = join(ROOT, 'src', name);
    const folder = existsSync(path) && statSync(path).isDirectory();
    return {
      name,
      role,
      layer,
      folder,
      surface: folder ? `src/${name}/index.ts` : `src/${name}.ts`,
    };
  }),
);
