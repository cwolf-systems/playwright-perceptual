import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { modules, type Module } from '../../tools/modules.mjs';

// What the architecture tests share: the repository's layout, its modules, and src/ compiled as
// the build compiles it, optionally with some files added or replaced, as the tests' probes are.

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** A path from the repository's root, with forward slashes. */
export const fromRoot = (fileName: string): string => relative(ROOT, fileName).split(sep).join('/');

export function named(name: string): Module {
  const module = modules.find((candidate) => candidate.name === name);
  if (!module) throw new Error(`no module ${name} in tools/modules.json`);
  return module;
}

/** The module a file in src/ belongs to, by its first folder or its name. */
export function moduleOf(file: string): Module | undefined {
  const [top, first, second] = file.split('/');
  if (top !== 'src' || first === undefined) return undefined;
  const name = second === undefined ? first.replace(/\.ts$/, '') : first;
  return modules.find((module) => module.name === name);
}

function buildConfig(): ts.ParsedCommandLine {
  const parsed = ts.getParsedCommandLineOfConfigFile(join(ROOT, 'tsconfig.build.json'), undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    },
  });
  if (!parsed) throw new Error('tsconfig.build.json did not parse');
  return parsed;
}

const config = buildConfig();

export const options: ts.CompilerOptions = { ...config.options, noEmit: true };

/** src/ compiled, and a way to resolve an import as the compiler does. */
export interface Compiled {
  readonly program: ts.Program;
  /** The file `specifier` imports from `fileName`, or undefined if it doesn't resolve. */
  resolve(specifier: string, fileName: string): ts.ResolvedModuleFull | undefined;
}

/** A compiler host that reads `overlay` (absolute paths, to their text) before the disk. */
export function overlaid(
  overlay: ReadonlyMap<string, string>,
  compilerOptions: ts.CompilerOptions,
): ts.CompilerHost {
  const host = ts.createCompilerHost(compilerOptions);
  const disk = ts.createCompilerHost(compilerOptions);
  host.getSourceFile = (fileName, language, ...rest) => {
    const text = overlay.get(fileName);
    return text === undefined
      ? disk.getSourceFile(fileName, language, ...rest)
      : ts.createSourceFile(fileName, text, language);
  };
  host.fileExists = (fileName) => overlay.has(fileName) || disk.fileExists(fileName);
  host.readFile = (fileName) => overlay.get(fileName) ?? disk.readFile(fileName);
  host.directoryExists = (directory) =>
    [...overlay.keys()].some((fileName) => fileName.startsWith(`${directory}/`)) ||
    (disk.directoryExists?.(directory) ?? true);
  return host;
}

/**
 * src/ as tsconfig.build.json compiles it, with `files` (paths from the root, to their text)
 * added, or in place of the files at those paths, and `overrides` over its options.
 */
export function compile(
  files: Readonly<Record<string, string>> = {},
  overrides: ts.CompilerOptions = {},
): Compiled {
  const overlay = new Map(Object.entries(files).map(([file, text]) => [join(ROOT, file), text]));
  const compilerOptions = { ...options, ...overrides };
  const host = overlaid(overlay, compilerOptions);
  const roots = [...new Set([...config.fileNames, ...overlay.keys()])];
  return {
    program: ts.createProgram(roots, compilerOptions, host),
    resolve: (specifier, fileName) =>
      ts.resolveModuleName(specifier, fileName, compilerOptions, host).resolvedModule,
  };
}

/** The files of src/ in `program`, as paths from the root. */
export const sources = (program: ts.Program): ts.SourceFile[] =>
  program.getSourceFiles().filter((source) => fromRoot(source.fileName).startsWith('src/'));
