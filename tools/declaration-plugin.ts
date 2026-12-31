/**
 * @module declaration-plugin
 */

import type { Plugin } from 'rolldown';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import {
  API,
  formatDiagnosticsWithColorAndContext
} from 'typescript/sync';

export const declarationPlugin = ({ outDir, tsconfig = 'tsconfig.json' }: { outDir: string; tsconfig?: string }): Plugin => {
  const configFile = resolve(tsconfig);
  const outputDir = resolve(outDir);

  return {
    name: 'declaration',

    buildStart() {
      this.addWatchFile(configFile);
    },

    buildEnd(error) {
      if (!error) {
        using api = new API();
        const config = api.readConfigFile(configFile);

        if (config.error) {
          this.error(formatDiagnosticsWithColorAndContext([config.error], api));
        }

        const parsed = api.parseJsonConfigFileContent(config.config, { configFileName: configFile });

        if (parsed.errors.length > 0) {
          this.error(formatDiagnosticsWithColorAndContext(parsed.errors, api));
        }

        const configuredFiles = new Set(parsed.fileNames.map(file => resolve(file)));
        const files = [...this.getModuleIds()].filter(file =>
          isAbsolute(file) &&
          /\.(?:[cm]?ts|tsx)$/.test(file) &&
          !/\.d\.[cm]?ts$/.test(file) &&
          configuredFiles.has(resolve(file))
        );

        if (files.length === 0) {
          this.error('no TypeScript source files found in the module graph');
        }

        const rootDir = parsed.options.rootDir ?? parsed.fileNames
          .map(file => resolve(file))
          .reduce((common, file) => {
            while (relative(common, file).split(sep)[0] === '..') {
              common = dirname(common);
            }

            return common;
          }, dirname(resolve(parsed.fileNames[0])));

        using program = api.createProgram(files, {
          ...parsed.options,
          rootDir,
          outDir: outputDir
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

        const outputFiles = program.getDeclarationEmit(files).outputFiles;

        for (const [file, output] of outputFiles) {
          const fileName = relative(outputDir, resolve(file)).split(sep).join('/');

          this.emitFile({
            type: 'asset',
            fileName,
            source: output.text
          });
        }

        this.info('emit ' + outDir + ' declarations: ' + outputFiles.size + ' files');
      }
    }
  };
};
