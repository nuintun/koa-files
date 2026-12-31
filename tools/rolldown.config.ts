/**
 * @module rolldown.config
 */

import { isBuiltin } from 'node:module';
import pkg from '../package.json' with { type: 'json' };
import { defineConfig, type RolldownOptions } from 'rolldown';

const externals = [
  // Dependencies.
  ...Object.keys(pkg.dependencies ?? {}),
  // Peer Dependencies.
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
      entryFileNames: `[name].${extension}`,
      chunkFileNames: `[name].${extension}`
    },
    onLog(level, log, handler) {
      if (level === 'warn' && log.code === 'CIRCULAR_DEPENDENCY') {
        return;
      }

      handler(level, log);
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
