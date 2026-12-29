/**
 * @module tests
 */

import Koa from 'koa';
import fs from 'node:fs';
import { get } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { server, type Options } from 'koa-files';
import { execFileSync } from 'node:child_process';
import { test, type TestContext } from 'node:test';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';

const root = fileURLToPath(new URL('.', import.meta.url));

async function createRoot(context: TestContext): Promise<{ directory: string; root: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'koa-files-'));
  const root = join(directory, 'root');

  context.after(() => {
    return rm(directory, {
      recursive: true,
      force: true
    });
  });

  await mkdir(root);

  return {
    directory,
    root
  };
}

async function listen(context: TestContext, app: Koa): Promise<string> {
  const httpServer = app.listen(0, '127.0.0.1');

  await once(httpServer, 'listening');

  context.after(
    () =>
      new Promise<void>((resolve, reject) => {
        httpServer.close(error => {
          if (error == null) {
            return resolve();
          }

          return reject(error);
        });
        httpServer.closeAllConnections();
      })
  );

  const address = httpServer.address();

  assert.ok(address != null && typeof address !== 'string');

  return 'http://127.0.0.1:' + address.port;
}

async function createServer(context: TestContext, root: string, options?: Options): Promise<string> {
  const app = new Koa();

  app.use(server(root, options));

  return listen(context, app);
}

test('serves files with expected headers', async context => {
  const url = await createServer(context, root);
  const response = await fetch(url + '/index.http');

  assert.equal(response.status, 200);
  assert.equal(await response.text(), await readFile(join(root, 'index.http'), 'utf8'));
  assert.ok(response.headers.has('Content-Type'));
  assert.match(response.headers.get('ETag') ?? '', /^W\//);
  assert.ok(response.headers.has('Last-Modified'));
  assert.equal(response.headers.get('Accept-Ranges'), 'bytes');
});

test('supports HEAD without a response body', async context => {
  const url = await createServer(context, root);
  const response = await fetch(url + '/index.http', { method: 'HEAD' });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Length'), `${(await readFile(join(root, 'index.http'))).byteLength}`);
  assert.equal(await response.text(), '');
});

test('passes unsupported methods to downstream middleware', async context => {
  const app = new Koa();

  app.use(server(root));
  app.use(context => {
    context.status = 405;
    context.body = 'method not allowed';
  });

  const url = await listen(context, app);
  const response = await fetch(url + '/index.http', { method: 'POST' });

  assert.equal(response.status, 405);
  assert.equal(await response.text(), 'method not allowed');
});

test('returns 404 for missing files, directories and paths outside root', async context => {
  const url = await createServer(context, root);

  for (const path of ['/missing.txt', '/', '/%2e%2e%2foutside.txt', '/index.http/']) {
    const response = await fetch(url + path);

    assert.equal(response.status, 404, path);
  }
});

test('returns 400 for paths containing null bytes', async context => {
  const url = await createServer(context, root);
  const response = await fetch(url + '/index.http%00');

  assert.equal(response.status, 400);
});

test('supports conditional requests', async context => {
  const url = await createServer(context, root, {
    headers: {
      ETag: '"file-tag"'
    }
  });

  const matched = await fetch(url + '/index.http', {
    headers: {
      'If-Match': '"other", "file-tag"'
    }
  });

  assert.equal(matched.status, 200);
  await matched.arrayBuffer();

  const notMatched = await fetch(url + '/index.http', {
    headers: {
      'If-Match': '"other"'
    }
  });

  assert.equal(notMatched.status, 412);
});

test('supports single byte ranges', async context => {
  const url = await createServer(context, root);
  const file = await readFile(join(root, 'index.http'));
  const response = await fetch(url + '/index.http', {
    headers: {
      Range: 'bytes=1-3'
    }
  });

  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Content-Range'), `bytes 1-3/${file.byteLength}`);
  assert.equal(response.headers.get('Content-Length'), '3');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), file.subarray(1, 4));
});

test('supports multipart byte ranges', async context => {
  const url = await createServer(context, root);
  const file = await readFile(join(root, 'index.http'));
  const original = await fetch(url + '/index.http');
  const contentType = original.headers.get('Content-Type');

  assert.ok(contentType);
  const partContentType = contentType.split(';', 1)[0];
  await original.arrayBuffer();

  const response = await fetch(url + '/index.http', {
    headers: {
      Range: 'bytes=0-1,8-10'
    }
  });

  assert.equal(response.status, 206);

  const multipartType = response.headers.get('Content-Type') ?? '';
  const boundary = /^multipart\/byteranges; boundary=(.+)$/i.exec(multipartType)?.[1];

  assert.ok(boundary);
  assert.equal(response.headers.get('Accept-Ranges'), 'bytes');

  const expected = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: ${partContentType}\r\nContent-Range: bytes 0-1/${file.byteLength}\r\n\r\n`),
    file.subarray(0, 2),
    Buffer.from(`\r\n--${boundary}\r\nContent-Type: ${partContentType}\r\nContent-Range: bytes 8-10/${file.byteLength}\r\n\r\n`),
    file.subarray(8, 11),
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ]);

  assert.equal(response.headers.get('Content-Length'), String(expected.byteLength));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
});

test('returns 416 for unsatisfiable byte ranges', async context => {
  const url = await createServer(context, root);
  const response = await fetch(url + '/index.http', {
    headers: {
      Range: 'bytes=99-100'
    }
  });

  assert.equal(response.status, 416);
  assert.equal(response.headers.get('Content-Range'), `bytes */${(await readFile(join(root, 'index.http'))).byteLength}`);
});

test('can disable byte ranges', async context => {
  const url = await createServer(context, root, { acceptRanges: false });
  const response = await fetch(url + '/index.http', {
    headers: {
      Range: 'bytes=1-3'
    }
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Accept-Ranges'), 'none');
  assert.equal(await response.text(), await readFile(join(root, 'index.http'), 'utf8'));
});

test('supports ignore and dynamic headers', async context => {
  const url = await createServer(context, root, {
    ignore: path => path.endsWith('github.mp4'),
    headers: path => ({
      'X-Served-File': path.endsWith('index.http') ? 'hello' : 'other'
    })
  });

  const ignored = await fetch(url + '/github.mp4');

  assert.equal(ignored.status, 404);

  const response = await fetch(url + '/index.http');

  assert.equal(response.headers.get('X-Served-File'), 'hello');
});

test('defer allows downstream middleware to respond first', async context => {
  const app = new Koa();

  app.use(server(root, { defer: true }));
  app.use(context => {
    if (context.path === '/index.http') {
      context.body = 'route response';
    }
  });

  const url = await listen(context, app);
  const response = await fetch(url + '/index.http');

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'route response');

  const fallback = await fetch(url + '/favicon.ico');

  assert.equal(fallback.status, 200);
  assert.deepEqual(Buffer.from(await fallback.arrayBuffer()), await readFile(join(root, 'favicon.ico')));
});

test('does not block when opening a FIFO', async context => {
  if (process.platform === 'win32') {
    context.skip('Named pipes are not supported by this test');
    return;
  }

  const { root } = await createRoot(context);
  const fifoPath = join(root, 'pipe');

  try {
    execFileSync('mkfifo', [fifoPath]);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      context.skip('mkfifo is not available in this environment');
      return;
    }

    throw error;
  }

  const url = await createServer(context, root);
  const response = await fetch(url + '/pipe', {
    signal: AbortSignal.timeout(2000)
  });

  assert.equal(response.status, 404);
});

test('closes the file descriptor after a client cancels a pending read', async context => {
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

  const url = await listen(context, app);
  const request = get(url + '/index.http');

  request.on('error', () => {});

  await readStarted;

  request.destroy();

  await clientClosed;
  finishRead?.();

  await closed;

  assert.equal(responseErrorCode, 'ERR_STREAM_PREMATURE_CLOSE');
  assert.equal(closeCount, 1);
});

test('closes the file descriptor when a read operation fails', async context => {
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

  const url = await listen(context, app);

  const response = await fetch(url + '/index.http').catch(error => {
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

test('serves symlinks and allows ignore to filter them', async context => {
  const { directory, root } = await createRoot(context);
  const inside = join(root, 'hello.txt');
  const outside = join(directory, 'outside.txt');

  await writeFile(inside, 'hello world');
  await writeFile(outside, 'outside');

  try {
    await symlink(inside, join(root, 'internal-link'));
    await symlink(outside, join(root, 'external-link'));
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string' &&
      ['EACCES', 'EPERM', 'ENOTSUP'].includes(error.code)
    ) {
      context.skip('Symbolic links are not supported in this environment');
      return;
    }

    throw error;
  }

  const url = await createServer(context, root);
  const internal = await fetch(url + '/internal-link');

  assert.equal(internal.status, 200);
  assert.equal(await internal.text(), 'hello world');

  const external = await fetch(url + '/external-link');

  assert.equal(external.status, 200);
  assert.equal(await external.text(), 'outside');

  const ignoredUrl = await createServer(context, root, {
    ignore: path => path.endsWith('external-link')
  });
  const ignored = await fetch(ignoredUrl + '/external-link');

  assert.equal(ignored.status, 404);
});
