/**
 * @module declaration-plugin
 */

import { relative, resolve, sep } from 'node:path';
import type { Plugin } from 'rolldown';
import { ScriptTarget } from 'typescript/ast';
import {
  API,
  formatDiagnosticsWithColorAndContext,
  ModuleKind,
  ModuleResolutionKind
} from 'typescript/sync';

export const declarationPlugin = (format: 'cjs' | 'esm'): Plugin => ({
  name: 'declaration',

  buildStart() {
    using api = new API();
    const sourceRoot = resolve('src');
    using program = api.createProgram([resolve(sourceRoot, 'index.ts')], {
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
      rootDir: sourceRoot,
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
      this.error(formatDiagnosticsWithColorAndContext(diagnostics, api));
    }

    const files = program.getSourceFiles()
      .filter(({ isDeclarationFile, fileName }) => {
        const path = relative(sourceRoot, fileName);

        return !isDeclarationFile && path !== '..' && !path.startsWith('..' + sep);
      })
      .map(({ fileName }) => fileName);
    const outputFiles = program.getDeclarationEmit(files).outputFiles;

    for (const [file, output] of outputFiles) {
      const fileName = relative(resolve(format), resolve(file)).split(sep).join('/');

      this.emitFile({
        type: 'asset',
        fileName,
        source: output.text
      });
    }

    this.info('emit ' + format + ' declarations: ' + outputFiles.size + ' files');
  }
});
