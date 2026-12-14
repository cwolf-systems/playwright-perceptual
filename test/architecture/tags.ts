import { join } from 'node:path';
import ts from 'typescript';
import { modules } from '../../tools/modules.mjs';
import { compile, fromRoot, options, overlaid, ROOT, sources, type Compiled } from './program.js';

// The @internal tags, held to the rule the build's stripInternal needs: a tag, on its own line in
// a /** */ block, on every export that core.ts and index.ts don't make public and on nothing
// else, since TypeScript strips whatever follows any comment that mentions the tag. And the
// declarations the build would publish, compiled, so a public type that refers to a stripped one
// fails here rather than in API Extractor.

const ENTRIES = new Set(['src/core.ts', 'src/index.ts']);
const INDEXES = new Set(modules.filter((module) => module.folder).map((module) => module.surface));
const TAG = /^\s*(\/\*\* @internal \*\/| \* @internal)$/;

type Kind = 'entry' | 'index' | 'module';
const kindOf = (file: string): Kind =>
  ENTRIES.has(file) ? 'entry' : INDEXES.has(file) ? 'index' : 'module';

const lineOf = (source: ts.SourceFile, position: number): number =>
  source.getLineAndCharacterOfPosition(position).line + 1;

const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === kind);

/** What each kind of file may hold: an index or an entry only re-exports, a module file only
 * exports on its declarations. */
export function shapeViolations({ program }: Compiled): string[] {
  return sources(program).flatMap((source) => {
    const file = fromRoot(source.fileName);
    const kind = kindOf(file);
    return source.statements.flatMap((statement) => {
      const at = `${file}:${lineOf(source, statement.getStart(source))}`;
      const reExport = ts.isExportDeclaration(statement) && statement.moduleSpecifier !== undefined;
      if (kind !== 'module') {
        const named = reExport && statement.exportClause !== undefined;
        const star = reExport && statement.exportClause === undefined && file === 'src/index.ts';
        return named || star
          ? []
          : [`${at}: ${file} only re-exports, each name listed: export { name } from './file.js'`];
      }
      if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
        return [`${at}: export each name on its declaration; export lists belong in an index.ts`];
      }
      if (hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) {
        return [`${at}: no export default; export the declaration by its name`];
      }
      return [];
    });
  });
}

/** Every symbol core.ts and index.ts export, followed to its declaration. */
function publicSymbols(program: ts.Program): Set<ts.Symbol> {
  const checker = program.getTypeChecker();
  const found = new Set<ts.Symbol>();
  for (const file of ENTRIES) {
    const source = program.getSourceFile(join(ROOT, file));
    const module = source && checker.getSymbolAtLocation(source);
    for (const symbol of module ? checker.getExportsOfModule(module) : []) {
      found.add(symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
    }
  }
  return found;
}

/** The names a statement exports, with the node its doc comment hangs from. */
function exported(statement: ts.Statement): { name: ts.Node; documented: ts.Node }[] {
  if (!hasModifier(statement, ts.SyntaxKind.ExportKeyword)) return [];
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.map((declaration) => ({
      name: declaration.name,
      documented: declaration,
    }));
  }
  const name = (statement as { name?: ts.Node }).name;
  return name ? [{ name, documented: statement }] : [];
}

const internalTags = (node: ts.Node): ts.JSDocTag[] =>
  ts.getJSDocTags(node).filter((tag) => tag.tagName.text === 'internal');

/**
 * Each export tagged @internal that is public, or not tagged and not public; each tag not on its
 * own line; and each mention of the tag anywhere else.
 */
export function tagViolations({ program }: Compiled): string[] {
  const checker = program.getTypeChecker();
  const open = publicSymbols(program);
  const original = (symbol: ts.Symbol): ts.Symbol =>
    symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

  return sources(program).flatMap((source) => {
    const file = fromRoot(source.fileName);
    const kind = kindOf(file);
    const wrong: string[] = [];
    const tagLines = new Set<number>();
    const note = (node: ts.Node, isPublic: boolean, label: string): void => {
      const tags = internalTags(node);
      for (const tag of tags) tagLines.add(lineOf(source, tag.tagName.end));
      const at = `${file}:${lineOf(source, node.getStart(source))}`;
      if (isPublic && tags.length > 0) wrong.push(`${at}: ${label} is public but tagged @internal`);
      if (!isPublic && tags.length === 0) {
        wrong.push(`${at}: ${label} is not public: tag it /** @internal */`);
      }
    };

    for (const statement of source.statements) {
      if (kind === 'module') {
        for (const { name, documented } of exported(statement)) {
          const symbol = checker.getSymbolAtLocation(name);
          if (symbol) note(documented, open.has(symbol), symbol.name);
        }
      } else if (
        kind === 'index' &&
        ts.isExportDeclaration(statement) &&
        statement.exportClause !== undefined &&
        ts.isNamedExports(statement.exportClause)
      ) {
        const names = statement.exportClause.elements.map((element) => element.name);
        const published = names.map((name) => {
          const symbol = checker.getSymbolAtLocation(name);
          return symbol !== undefined && open.has(original(symbol));
        });
        if (published.some((value) => value !== published[0])) {
          wrong.push(
            `${file}:${lineOf(source, statement.getStart(source))}: public and internal names ` +
              'share one statement; the build strips a tagged statement whole, so split it',
          );
          for (const tag of internalTags(statement)) tagLines.add(lineOf(source, tag.tagName.end));
        } else {
          note(
            statement,
            published[0] === true,
            names.map((name) => name.getText(source)).join(', '),
          );
        }
      }
    }

    const lines = source.text.split('\n');
    lines.forEach((text, index) => {
      const line = index + 1;
      if (!text.includes('@internal')) return;
      if (!tagLines.has(line)) {
        wrong.push(
          `${file}:${line}: @internal outside a tag on an export that is not public. The build ` +
            'strips whatever follows any comment that mentions it, so mention it nowhere else',
        );
      } else if (!TAG.test(text)) {
        wrong.push(`${file}:${line}: put @internal on its own line in a /** */ block`);
      }
    });
    return wrong;
  });
}

/**
 * The declarations the build would publish, with stripInternal, compiled on their own: an error
 * there is a public declaration that refers to something the build strips.
 */
export function declarationViolations(files: Readonly<Record<string, string>> = {}): string[] {
  const outDir = join(ROOT, 'test-results', 'declarations');
  const { program } = compile(files, {
    noEmit: false,
    emitDeclarationOnly: true,
    declarationMap: false,
    sourceMap: false,
    inlineSources: false,
    outDir,
  });
  const emitted = new Map<string, string>();
  program.emit(undefined, (fileName, text) => emitted.set(fileName, text), undefined, true);
  const published = ts.createProgram(
    [...emitted.keys()],
    { ...options, skipLibCheck: false, noEmit: true },
    overlaid(emitted, options),
  );
  return published
    .getSourceFiles()
    .filter((declarations) => emitted.has(declarations.fileName))
    .flatMap((declarations) =>
      ts.getPreEmitDiagnostics(published, declarations).map((diagnostic) => {
        const built = fromRoot(declarations.fileName).replace(/^test-results\/declarations/, 'src');
        const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');
        return (
          `${built.replace(/\.d\.ts$/, '.ts')}, as published: ${message} A public declaration ` +
          'refers to something tagged @internal, which the build strips: make it public, or ' +
          'stop referring to it'
        );
      }),
    );
}
