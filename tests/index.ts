/**
 * @module tests
 */

import Koa from 'koa';
import { type Options, server } from 'koa-files';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { get } from 'node:http';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

async function createRoot(testContext: TestContext): Promise<{ directory: string; root: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'koa-files-'));
  const root = join(directory, 'root');

  testContext.after(() => rm(directory, { recursive: true, force: true }));

  await mkdir(root);
  await writeFile(join(root, 'hello.txt'), 'hello world');
  await writeFile(join(root, 'empty.txt'), '');

  return { directory, root };
}

async function listen(testContext: TestContext, app: Koa): Promise<string> {
  const httpServer = app.listen(0, '127.0.0.1');

  await once(httpServer, 'listening');

  testContext.after(() => new Promise<void>((resolve, reject) => {
    httpServer.close(error => error == null ? resolve() : reject(error));
    httpServer.closeAllConnections();
  }));

  const address = httpServer.address();

  assert.ok(address != null && typeof address !== 'string');

  return 'http://127.0.0.1:' + address.port;
}

async function createServer(testContext: TestContext, root: string, options?: Options): Promise<string> {
  const app = new Koa();

  app.use(server(root, options));

  return listen(testContext, app);
}

test('serves files with expected headers', async testContext => {
  const { root } = await createRoot(testContext);
  const url = await createServer(testContext, root);
  const response = await fetch(url + '/hello.txt');

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'hello world');
  assert.match(response.headers.get('Content-Type') ?? '', /^text\/plain/);
  assert.match(response.headers.get('ETag') ?? '', /^W\//);
  assert.ok(response.headers.has('Last-Modified'));
  assert.equal(response.headers.get('Accept-Ranges'), 'bytes');
});

test('supports HEAD without a response body', async testContext => {
  const { root } = await createRoot(testContext);
  const url = await createServer(testContext, root);
  const response = await fetch(url + '/hello.txt', { method: 'HEAD' });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Length'), '11');
  assert.equal(await response.text(), '');
});

test('passes unsupported methods to downstream middleware', async testContext => {
  const { root } = await createRoot(testContext);
  const app = new Koa();

  app.use(server(root));
  app.use(context => {
    context.status = 405;
    context.body = 'method not allowed';
  });

  const url = await listen(testContext, app);
  const response = await fetch(url + '/hello.txt', { method: 'POST' });

  assert.equal(response.status, 405);
  assert.equal(await response.text(), 'method not allowed');
});

test('returns 404 for missing files, directories and paths outside root', async testContext => {
  const { root } = await createRoot(testContext);
  await mkdir(join(root, 'directory'));

  const url = await createServer(testContext, root);

  for (const path of ['/missing.txt', '/directory/', '/%2e%2e%2foutside.txt', '/hello.txt/']) {
    const response = await fetch(url + path);

    assert.equal(response.status, 404, path);
  }
});

test('returns 400 for paths containing null bytes', async testContext => {
  const { root } = await createRoot(testContext);
  const url = await createServer(testContext, root);
  const response = await fetch(url + '/hello%00.txt');

  assert.equal(response.status, 400);
});

test('supports conditional requests', async testContext => {
  const { root } = await createRoot(testContext);
  const url = await createServer(testContext, root, {
    headers: {
      ETag: '"file-tag"'
    }
  });

  const matched = await fetch(url + '/hello.txt', {
    headers: {
      'If-Match': '"other", "file-tag"'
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
});

test('supports single and multiple byte ranges', async testContext => {
  const { root } = await createRoot(testContext);
  const url = await createServer(testContext, root);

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

test('returns 416 for unsatisfiable byte ranges', async testContext => {
  const { root } = await createRoot(testContext);
  const url = await createServer(testContext, root);
  const response = await fetch(url + '/hello.txt', {
    headers: {
      Range: 'bytes=99-100'
    }
  });

  assert.equal(response.status, 416);
  assert.equal(response.headers.get('Content-Range'), 'bytes */11');
});

test('can disable byte ranges', async testContext => {
  const { root } = await createRoot(testContext);
  const url = await createServer(testContext, root, { acceptRanges: false });
  const response = await fetch(url + '/hello.txt', {
    headers: {
      Range: 'bytes=1-3'
    }
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Accept-Ranges'), 'none');
  assert.equal(await response.text(), 'hello world');
});

test('supports ignore and dynamic headers', async testContext => {
  const { root } = await createRoot(testContext);
  const url = await createServer(testContext, root, {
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

test('defer allows downstream middleware to respond first', async testContext => {
  const { root } = await createRoot(testContext);
  const app = new Koa();

  app.use(server(root, { defer: true }));
  app.use(context => {
    if (context.path === '/hello.txt') {
      context.body = 'route response';
    }
  });

  const url = await listen(testContext, app);
  const response = await fetch(url + '/hello.txt');

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'route response');

  const fallback = await fetch(url + '/empty.txt');

  assert.equal(fallback.status, 200);
  assert.equal(await fallback.text(), '');
});

test('does not block when opening a FIFO', async testContext => {
  if (process.platform === 'win32') {
    testContext.skip('Named pipes are not supported by this test');
    return;
  }

  const { root } = await createRoot(testContext);
  const fifoPath = join(root, 'pipe');

  try {
    execFileSync('mkfifo', [fifoPath]);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      testContext.skip('mkfifo is not available in this environment');
      return;
    }

    throw error;
  }

  const url = await createServer(testContext, root);
  const response = await fetch(url + '/pipe', {
    signal: AbortSignal.timeout(2000)
  });

  assert.equal(response.status, 404);
});

test('closes the file descriptor after a client cancels a pending read', async testContext => {
  const { root } = await createRoot(testContext);
  let closeCount = 0;
  let resolveClosed: () => void = () => {};
  const closed = new Promise<void>(resolve => {
    resolveClosed = resolve;
  });

  let resolveClientClosed: () => void = () => {};
  const clientClosed = new Promise<void>(resolve => {
    resolveClientClosed = resolve;
  });

  let resolveReadStarted: () => void = () => {};
  let finishRead: (() => void) | undefined;
  const readStarted = new Promise<void>(resolve => {
    resolveReadStarted = resolve;
  });

  const fileSystem: NonNullable<Options['fs']> = {
    close(fd, callback) {
      fs.close(fd, error => {
        closeCount++;
        resolveClosed();
        callback(error);
      });
    },
    fstat: fs.fstat,
    read(fd, buffer, offset, length, position, callback) {
      finishRead = () => {
        fs.read(fd, buffer as unknown as Buffer, offset, length, position, (error, bytesRead) => {
          callback(error, bytesRead, buffer);
        });
      };
      resolveReadStarted();
    },
    open: fs.open
  };

  const app = new Koa();
  let responseErrorCode: string | undefined;

  app.on('error', error => {
    responseErrorCode = 'code' in error ? String(error.code) : undefined;
  });
  app.use(async (context, next) => {
    context.res.once('close', () => {
      if (!context.res.writableFinished) {
        resolveClientClosed();
      }
    });
    await next();
  });
  app.use(server(root, { fs: fileSystem }));

  const url = await listen(testContext, app);
  const request = get(url + '/hello.txt');

  request.on('error', () => {});

  await readStarted;

  request.destroy();

  await clientClosed;
  finishRead?.();

  await closed;

  assert.equal(responseErrorCode, 'ERR_STREAM_PREMATURE_CLOSE');
  assert.equal(closeCount, 1);
});

test('closes the file descriptor when a read operation fails', async testContext => {
  const { root } = await createRoot(testContext);
  let closeCount = 0;
  let resolveClosed: () => void = () => {};
  const closed = new Promise<void>(resolve => {
    resolveClosed = resolve;
  });

  const fileSystem: NonNullable<Options['fs']> = {
    close(fd, callback) {
      fs.close(fd, error => {
        closeCount++;
        resolveClosed();
        callback(error);
      });
    },
    fstat: fs.fstat,
    read(_fd, buffer, _offset, _length, _position, callback) {
      setImmediate(() => {
        callback(new Error('read failed'), 0, buffer);
      });
    },
    open: fs.open
  };

  const app = new Koa();
  let readError: Error | undefined;

  app.on('error', error => {
    readError = error;
  });
  app.use(server(root, { fs: fileSystem }));

  const url = await listen(testContext, app);

  const response = await fetch(url + '/hello.txt').catch(error => {
    assert.ok(error instanceof TypeError);
    return null;
  });

  if (response != null) {
    await assert.rejects(response.arrayBuffer());
  }

  await closed;

  assert.equal(readError?.message, 'read failed');
  assert.equal(closeCount, 1);
});

test('serves symlinks and allows ignore to filter them', async testContext => {
  const { directory, root } = await createRoot(testContext);
  const inside = join(root, 'hello.txt');
  const outside = join(directory, 'outside.txt');

  await writeFile(outside, 'outside');

  try {
    await symlink(inside, join(root, 'internal-link'));
    await symlink(outside, join(root, 'external-link'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && typeof error.code === 'string' && ['EACCES', 'EPERM', 'ENOTSUP'].includes(error.code)) {
      testContext.skip('Symbolic links are not supported in this environment');
      return;
    }

    throw error;
  }

  const url = await createServer(testContext, root);
  const internal = await fetch(url + '/internal-link');

  assert.equal(internal.status, 200);
  assert.equal(await internal.text(), 'hello world');

  const external = await fetch(url + '/external-link');

  assert.equal(external.status, 200);
  assert.equal(await external.text(), 'outside');

  const ignoredUrl = await createServer(testContext, root, {
    ignore: path => path.endsWith('external-link')
  });
  const ignored = await fetch(ignoredUrl + '/external-link');

  assert.equal(ignored.status, 404);
});
