/**
 * @module rolldown.config
 */

import { isBuiltin } from 'node:module';
import { defineConfig, type RolldownOptions } from 'rolldown';
import pkg from '../package.json' with { type: 'json' };
import { declarationPlugin } from './declaration-plugin';

const externals = [
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {})
];

const banner = `/**
 * @module koa-files
 * @package ${pkg.name}
 * @license ${pkg.license}
 * @version ${pkg.version}
 * @author ${pkg.author.name} <${pkg.author.email}>
 * @description ${pkg.description}
 * @see ${pkg.homepage}
 */
`;

const createConfig = (format: 'cjs' | 'es'): RolldownOptions => {
  const cjs = format === 'cjs';
  const extension = cjs ? 'cjs' : 'js';

  return {
    input: 'src/index.ts',
    output: {
      banner,
      exports: 'named',
      preserveModules: true,
      dir: cjs ? 'cjs' : 'esm',
      format,
      generatedCode: { constBindings: true },
      entryFileNames: `[name].${extension}`,
      chunkFileNames: `[name].${extension}`
    },
    plugins: [declarationPlugin(cjs ? 'cjs' : 'esm')],
    onwarn(warning, warn) {
      if (warning.code !== 'CIRCULAR_DEPENDENCY') {
        warn(warning);
      }
    },
    external(source) {
      if (isBuiltin(source)) {
        return true;
      }

      return externals.some(name => source === name || source.startsWith(`${name}/`));
    }
  };
};

export default defineConfig([createConfig('cjs'), createConfig('es')]);
