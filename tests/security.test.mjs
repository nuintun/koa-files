import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import Koa from 'koa';
import { test } from 'node:test';
import { server } from '../esm/index.js';

test('serves internal symlinks and rejects symlinks outside root', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'koa-files-'));
  const root = join(directory, 'root');
  const outside = join(directory, 'outside.txt');
  const inside = join(root, 'inside.txt');

  t.after(() => rm(directory, { recursive: true, force: true }));

  await mkdir(root);
  await writeFile(inside, 'inside');
  await writeFile(outside, 'outside');

  try {
    await symlink(inside, join(root, 'internal-link'));
    await symlink(outside, join(root, 'external-link'));
    await symlink('external-link', join(root, 'nested-external-link'));
    await symlink('loop-link', join(root, 'loop-link'));
  } catch (error) {
    if (error.code === 'EPERM' || error.code === 'ENOTSUP') {
      t.skip('Symbolic links are not supported in this environment');
      return;
    }

    throw error;
  }

  const app = new Koa();
  app.use(
    server(root, {
      headers: {
        ETag: '"file,tag"'
      }
    })
  );

  const httpServer = app.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');

  t.after(async () => {
    await new Promise((resolve, reject) => {
      httpServer.close(error => error == null ? resolve() : reject(error));
    });
  });

  const address = httpServer.address();

  assert.ok(address != null && typeof address !== 'string');

  const url = `http://127.0.0.1:${address.port}`;

  const internalResponse = await fetch(`${url}/internal-link`);

  assert.equal(internalResponse.status, 200);
  assert.equal(await internalResponse.text(), 'inside');
  assert.equal(internalResponse.headers.get('X-Content-Type-Options'), 'nosniff');

  const conditionalResponse = await fetch(`${url}/inside.txt`, {
    headers: {
      'If-Match': '"other", "file,tag"'
    }
  });

  assert.equal(conditionalResponse.status, 200);

  const externalResponse = await fetch(`${url}/external-link`);

  assert.equal(externalResponse.status, 404);

  const nestedExternalResponse = await fetch(`${url}/nested-external-link`);

  assert.equal(nestedExternalResponse.status, 404);

  const loopResponse = await fetch(`${url}/loop-link`);

  assert.equal(loopResponse.status, 404);
});
