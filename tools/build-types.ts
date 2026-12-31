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
  const outDir = resolve(format);
  const extension = format === 'cjs' ? 'cjs' : 'js';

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
    outDir,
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
  const declarationFiles = new Set([...outputFiles.keys()].map(file => resolve(file)));

  for (const [file, output] of outputFiles) {
    const content = output.text.replace(
      /(from\s*|import\s*\(\s*)(['"])(\.{1,2}\/[^'"]+)\2/g,
      (_match, prefix: string, quote: string, specifier: string) => {
        if (/\.json$/.test(specifier)) {
          return prefix + quote + specifier + quote;
        }

        const path = specifier.replace(/\.(?:[cm]?js|[cm]?ts)$/, '');
        const declaration = resolve(dirname(file), path + '.d.ts');
        const index = resolve(dirname(file), path, 'index.d.ts');

        if (declarationFiles.has(declaration)) {
          return prefix + quote + path + '.' + extension + quote;
        }

        if (declarationFiles.has(index)) {
          return prefix + quote + path + '/index.' + extension + quote;
        }

        throw new Error("failed to resolve declaration '" + specifier + "' from '" + file + "'");
      }
    );
    const target = format === 'cjs' ? file.replace(/\.d\.ts$/, '.d.cts') : file;

    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }

  console.log('build ' + format + ' declarations: ' + outputFiles.size + ' files');
};

await buildTypes('esm');
await buildTypes('cjs');
