/**
 * @module clean
 */

import { rm } from 'node:fs/promises';

await Promise.all([
  rm('cjs', { recursive: true, force: true }),
  rm('esm', { recursive: true, force: true })
]);
