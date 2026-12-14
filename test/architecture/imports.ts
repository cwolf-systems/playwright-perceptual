import ts from 'typescript';
import { fromRoot, moduleOf, sources, type Compiled } from './program.js';

// The layering, checked on resolved paths: every import, export ... from, import type, import()
// and import('...') type in src/, wherever its file sits and however its path is spelled.

interface Import {
  readonly specifier: string;
  readonly node: ts.Node;
  readonly dynamic: boolean;
}

function importsOf(source: ts.SourceFile): Import[] {
  const found: Import[] = [];
  const visit = (node: ts.Node): void => {
    let specifier: ts.Expression | undefined;
    let dynamic = false;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      specifier = node.moduleReference.expression;
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      specifier = node.arguments[0];
      dynamic = true;
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      specifier = node.argument.literal;
    }
    if (specifier !== undefined) {
      found.push({
        specifier: ts.isStringLiteralLike(specifier) ? specifier.text : specifier.getText(source),
        node,
        dynamic,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** What is wrong with one import from `file`, or undefined. */
function problemWith(compiled: Compiled, source: ts.SourceFile, found: Import): string | undefined {
  if (found.dynamic) return 'is an import(): src/ imports statically';
  if (found.specifier === 'node:module' || found.specifier === 'module') {
    return 'offers createRequire, which loads modules out of sight of this check: src/ imports statically';
  }
  const resolved = compiled.resolve(found.specifier, source.fileName);
  const relativePath = found.specifier.startsWith('.');
  if (resolved === undefined) return relativePath ? 'does not resolve' : undefined;
  if (resolved.isExternalLibraryImport === true) return undefined;
  const file = fromRoot(source.fileName);
  const target = fromRoot(resolved.resolvedFileName);
  const importer = moduleOf(file);
  const imported = moduleOf(target);
  if (importer === undefined) return undefined; // The module map's test reports the file.
  if (imported === undefined) return `reaches ${target}, which is in no module`;
  if (imported === importer) {
    return importer.folder && target === importer.surface && file !== importer.surface
      ? `is ${importer.name}'s own index.ts, which makes a cycle: import the file directly`
      : undefined;
  }
  if (imported.layer >= importer.layer) {
    return (
      `is ${imported.name} (layer ${imported.layer}), and ${importer.name} ` +
      `(layer ${importer.layer}) imports only lower layers`
    );
  }
  return target === imported.surface
    ? undefined
    : `is ${target}, inside ${imported.name}: import it through ${imported.surface}`;
}

/** Each import in src/ that breaks the layering, as `file:line: 'specifier' problem`. */
export function importViolations(compiled: Compiled): string[] {
  return sources(compiled.program).flatMap((source) =>
    importsOf(source).flatMap((found) => {
      const problem = problemWith(compiled, source, found);
      if (problem === undefined) return [];
      const line = source.getLineAndCharacterOfPosition(found.node.getStart(source)).line + 1;
      return [`${fromRoot(source.fileName)}:${line}: '${found.specifier}' ${problem}`];
    }),
  );
}
