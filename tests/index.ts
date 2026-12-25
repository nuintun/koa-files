import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import Koa from 'koa';
import { test, type TestContext } from 'node:test';
const entry = '../esm/index.js';
const { server }: typeof import('../src/index.ts') = await import(entry);

async function createRoot(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'koa-files-'));
  const root = join(directory, 'root');

  t.after(() => rm(directory, { recursive: true, force: true }));

  await mkdir(root);
  await writeFile(join(root, 'hello.txt'), 'hello world');
  await writeFile(join(root, 'empty.txt'), '');

  return { directory, root };
}

async function listen(t: TestContext, app: Koa) {
  const httpServer = app.listen(0, '127.0.0.1');

  await once(httpServer, 'listening');

  t.after(() => new Promise((resolve, reject) => {
    httpServer.close(error => error == null ? resolve() : reject(error));
    httpServer.closeAllConnections();
  }));

  const address = httpServer.address();

  assert.ok(address != null && typeof address !== 'string');

  return 'http://127.0.0.1:' + address.port;
}

async function createServer(t: TestContext, root: string, options?: Parameters<typeof server>[1]) {
  const app = new Koa();

  app.use(server(root, options));

  return listen(t, app);
}

test('serves files with expected headers', async t => {
  const { root } = await createRoot(t);
  const url = await createServer(t, root);
  const response = await fetch(url + '/hello.txt');

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'hello world');
  assert.match(response.headers.get('Content-Type') ?? '', /^text\/plain/);
  assert.match(response.headers.get('ETag') ?? '', /^W\//);
  assert.ok(response.headers.has('Last-Modified'));
  assert.equal(response.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
});

test('supports HEAD without a response body', async t => {
  const { root } = await createRoot(t);
  const url = await createServer(t, root);
  const response = await fetch(url + '/hello.txt', { method: 'HEAD' });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Length'), '11');
  assert.equal(await response.text(), '');
});

test('passes unsupported methods to downstream middleware', async t => {
  const { root } = await createRoot(t);
  const app = new Koa();

  app.use(server(root));
  app.use(context => {
    context.status = 405;
    context.body = 'method not allowed';
  });

  const url = await listen(t, app);
  const response = await fetch(url + '/hello.txt', { method: 'POST' });

  assert.equal(response.status, 405);
  assert.equal(await response.text(), 'method not allowed');
});

test('returns 404 for missing files, directories and paths outside root', async t => {
  const { root } = await createRoot(t);
  await mkdir(join(root, 'directory'));

  const url = await createServer(t, root);

  for (const path of ['/missing.txt', '/directory/', '/%2e%2e%2foutside.txt', '/hello.txt/']) {
    const response = await fetch(url + path);

    assert.equal(response.status, 404, path);
  }
});

test('returns 400 for paths containing null bytes', async t => {
  const { root } = await createRoot(t);
  const url = await createServer(t, root);
  const response = await fetch(url + '/hello%00.txt');

  assert.equal(response.status, 400);
});

test('supports conditional requests and quoted ETags containing commas', async t => {
  const { root } = await createRoot(t);
  const url = await createServer(t, root, {
    headers: {
      ETag: '"file,tag"'
    }
  });

  const matched = await fetch(url + '/hello.txt', {
    headers: {
      'If-Match': '"other", "file,tag"'
    }
  });

  assert.equal(matched.status, 200);
  await matched.arrayBuffer();

  const notMatched = await fetch(url + '/hello.txt', {
    headers: {
      'If-Match': '"other"'
    }
  });

  assert.equal(notMatched.status, 412);

  const defaultUrl = await createServer(t, root);
  const initial = await fetch(defaultUrl + '/hello.txt');
  const etag = initial.headers.get('ETag');

  const lastModified = initial.headers.get('Last-Modified');

  assert.ok(etag);
  assert.ok(lastModified);
  await initial.arrayBuffer();

  const fresh = await fetch(defaultUrl + '/hello.txt', {
    headers: {
      'If-None-Match': etag
    }
  });

  assert.equal(fresh.status, 304);

  const modified = await fetch(defaultUrl + '/hello.txt', {
    headers: {
      'If-Modified-Since': lastModified
    }
  });

  assert.equal(modified.status, 304);
});

test('supports single and multiple byte ranges', async t => {
  const { root } = await createRoot(t);
  const url = await createServer(t, root);

  const single = await fetch(url + '/hello.txt', {
    headers: {
      Range: 'bytes=1-3'
    }
  });

  assert.equal(single.status, 206);
  assert.equal(single.headers.get('Content-Range'), 'bytes 1-3/11');
  assert.equal(await single.text(), 'ell');

  const multiple = await fetch(url + '/hello.txt', {
    headers: {
      Range: 'bytes=0-1,8-10'
    }
  });

  assert.equal(multiple.status, 206);
  assert.match(multiple.headers.get('Content-Type') ?? '', /^multipart\/byteranges; boundary=/);

  const body = await multiple.text();

  assert.match(body, /he/);
  assert.match(body, /rld/);
});

test('returns 416 for unsatisfiable byte ranges', async t => {
  const { root } = await createRoot(t);
  const url = await createServer(t, root);
  const response = await fetch(url + '/hello.txt', {
    headers: {
      Range: 'bytes=99-100'
    }
  });

  assert.equal(response.status, 416);
  assert.equal(response.headers.get('Content-Range'), 'bytes */11');
});

test('can disable byte ranges', async t => {
  const { root } = await createRoot(t);
  const url = await createServer(t, root, { acceptRanges: false });
  const response = await fetch(url + '/hello.txt', {
    headers: {
      Range: 'bytes=1-3'
    }
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Accept-Ranges'), 'none');
  assert.equal(await response.text(), 'hello world');
});

test('supports ignore and dynamic headers', async t => {
  const { root } = await createRoot(t);
  const url = await createServer(t, root, {
    ignore: path => path.endsWith('empty.txt'),
    headers: path => ({
      'X-Served-File': path.endsWith('hello.txt') ? 'hello' : 'other'
    })
  });

  const ignored = await fetch(url + '/empty.txt');

  assert.equal(ignored.status, 404);

  const response = await fetch(url + '/hello.txt');

  assert.equal(response.headers.get('X-Served-File'), 'hello');
});

test('defer allows downstream middleware to respond first', async t => {
  const { root } = await createRoot(t);
  const app = new Koa();

  app.use(server(root, { defer: true }));
  app.use(context => {
    if (context.path === '/hello.txt') {
      context.body = 'route response';
    }
  });

  const url = await listen(t, app);
  const response = await fetch(url + '/hello.txt');

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'route response');

  const fallback = await fetch(url + '/empty.txt');

  assert.equal(fallback.status, 200);
  assert.equal(await fallback.text(), '');
});

test('serves internal symlinks and rejects external and nested external symlinks', async t => {
  const { directory, root } = await createRoot(t);
  const inside = join(root, 'hello.txt');
  const outside = join(directory, 'outside.txt');

  await writeFile(outside, 'outside');

  try {
    await symlink(inside, join(root, 'internal-link'));
    await symlink(outside, join(root, 'external-link'));
    await symlink('external-link', join(root, 'nested-external-link'));
    await symlink('loop-link', join(root, 'loop-link'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && typeof error.code === 'string' && ['EACCES', 'EPERM', 'ENOTSUP'].includes(error.code)) {
      t.skip('Symbolic links are not supported in this environment');
      return;
    }

    throw error;
  }

  const url = await createServer(t, root);
  const internal = await fetch(url + '/internal-link');

  assert.equal(internal.status, 200);
  assert.equal(await internal.text(), 'hello world');

  for (const path of ['/external-link', '/nested-external-link', '/loop-link']) {
    const response = await fetch(url + path);

    assert.equal(response.status, 404, path);
  }
});
