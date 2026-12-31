/**
 * @module build-types
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { ScriptTarget } from 'typescript/ast';
import {
  API,
  formatDiagnosticsWithColorAndContext,
  ModuleKind,
  ModuleResolutionKind
} from 'typescript/sync';

const entry = resolve('src/index.ts');

const buildTypes = async (format: 'cjs' | 'esm'): Promise<void> => {
  using api = new API();
  using program = api.createProgram([entry], {
    strict: true,
    noUnusedLocals: true,
    noUnusedParameters: true,
    noImplicitOverride: true,
    target: ScriptTarget.ESNext,
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    declaration: true,
    emitDeclarationOnly: true,
    noEmitOnError: true,
    skipLibCheck: true,
    esModuleInterop: true,
    resolveJsonModule: true,
    allowImportingTsExtensions: true,
    rewriteRelativeImportExtensions: true,
    rootDir: resolve('src'),
    outDir: resolve(format),
    types: ['node']
  });

  const diagnostics = [
    ...program.getGlobalDiagnostics(),
    ...program.getProgramDiagnostics(),
    ...program.getSyntacticDiagnostics(),
    ...program.getSemanticDiagnostics()
  ];

  if (diagnostics.length > 0) {
    throw new Error(formatDiagnosticsWithColorAndContext(diagnostics, api));
  }

  const outputFiles = program.getDeclarationEmit([entry]).outputFiles;

  for (const [file, output] of outputFiles) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, output.text);
  }

  console.log('build ' + format + ' declarations: ' + outputFiles.size + ' files');
};

await buildTypes('cjs');
await buildTypes('esm');
