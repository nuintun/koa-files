/**
 * @module Service
 */

import { Context } from 'koa';
import fs, { constants, Stats } from 'node:fs';
import { ReadStream } from './ReadStream';
import { isFunction } from './utils/type';
import { FileSystem, close, fstat, open, realpath } from './utils/fs';
import { extname, join, resolve } from 'node:path';
import { hasTrailingSlash, isOutRoot, unixify } from './utils/path';
import { createETag, decodeURI, isConditionalGET, isPreconditionFailed, parseRanges } from './utils/http';

const OPEN_FLAGS = constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW;

interface Headers {
  [key: string]: string | string[];
}

interface IgnoreFunction {
  (path: string): Promise<boolean> | boolean;
}

interface HighWaterMarkFunction {
  (path: string, stats: Stats): Promise<number> | number;
}

interface HeadersFunction {
  (path: string, stats: Stats): Promise<Headers | void> | Headers | void;
}

export interface Options {
  etag?: boolean;
  fs?: FileSystem;
  acceptRanges?: boolean;
  lastModified?: boolean;
  ignore?: IgnoreFunction;
  headers?: Headers | HeadersFunction;
  highWaterMark?: number | HighWaterMarkFunction;
}

/**
 * @class Service
 */
export class Service {
  readonly #root: string;
  readonly #realRoot: Promise<string | null>;
  readonly #options: Options & {
    fs: FileSystem;
    ignore: IgnoreFunction;
    headers: HeadersFunction;
    highWaterMark: HighWaterMarkFunction;
  };

  /**
   * @constructor
   * @description Create file service.
   * @param root The file service root.
   * @param options The file service options.
   */
  constructor(root: string, options: Options = {}) {
    this.#root = unixify(resolve(root));

    const { ignore, headers, highWaterMark = 65536 } = options;

    this.#options = {
      ...options,
      fs: options.fs ?? fs,
      ignore: isFunction(ignore) ? ignore : () => false,
      headers: isFunction(headers) ? headers : () => headers,
      highWaterMark: isFunction(highWaterMark) ? highWaterMark : () => highWaterMark
    };

    this.#realRoot = realpath(this.#options.fs, this.#root);
  }

  /**
   * @private
   * @method #setupHeaders
   * @description Setup headers.
   * @param context The koa context.
   * @param path The file path.
   * @param stats The file stats.
   */
  async #setupHeaders({ response }: Context, path: string, stats: Stats): Promise<void> {
    const options = this.#options;

    // Set status.
    response.status = 200;

    // Set Content-Type.
    response.type = extname(path);

    // Get headers.
    const headers = await options.headers(path, stats);

    // If headers not empty, set headers.
    if (headers) {
      response.set(headers);
    }

    // X-Content-Type-Options.
    response.set('X-Content-Type-Options', 'nosniff');

    // Accept-Ranges.
    if (options.acceptRanges === false) {
      // Set Accept-Ranges to none tell client not support.
      response.set('Accept-Ranges', 'none');
    } else {
      // Set Accept-Ranges.
      response.set('Accept-Ranges', 'bytes');
    }

    // ETag.
    if (options.etag === false) {
      // Remove ETag.
      response.remove('ETag');
    } else if (!response.get('ETag')) {
      // Set weak ETag.
      response.set('ETag', createETag(stats));
    }

    // Last-Modified.
    if (options.lastModified === false) {
      // Remove Last-Modified.
      response.remove('Last-Modified');
    } else if (!response.get('Last-Modified')) {
      // Set last modified from mtime.
      response.set('Last-Modified', stats.mtime.toUTCString());
    }
  }

  /**
   * @public
   * @method respond
   * @description Respond file.
   * @param context The koa context.
   */
  public async respond(context: Context): Promise<boolean> {
    const { request } = context;
    const { method } = request;

    // Only support GET and HEAD (405).
    if (method !== 'GET' && method !== 'HEAD') {
      return false;
    }

    // Get pathname of file.
    const pathname = decodeURI(request.path);

    // Pathname decode failed or includes null byte(s).
    if (pathname === -1 || pathname.includes('\0')) {
      return context.throw(400);
    }

    // Get service root.
    const root = this.#root;
    // Get file path.
    const path = unixify(join(root, pathname));

    // Malicious path (403).
    if (isOutRoot(path, root)) {
      return false;
    }

    // Get options.
    const options = this.#options;

    // Is ignore path or file (403).
    if (await options.ignore(path)) {
      return false;
    }

    // Get real root and file paths.
    const realRoot = await this.#realRoot;
    const realPath = await realpath(options.fs, path);

    // File does not exist or resolves outside root.
    if (realRoot == null || realPath == null || isOutRoot(realPath, realRoot)) {
      return false;
    }

    // Open without blocking on special files or following a replacement symlink.
    const fd = await open(
      options.fs,
      realPath,
      OPEN_FLAGS
    );

    if (fd == null) {
      return false;
    }

    let fileDescriptor: number | null = fd;

    try {
      // File stats from the opened file descriptor.
      const stats = await fstat(options.fs, fd);

      // Check file stats.
      if (stats == null || !stats.isFile() || hasTrailingSlash(path)) {
        return false;
      }

      // Verify the opened file itself, not only the path checked before open.
      if (process.platform === 'linux') {
        const openedPath = await realpath(options.fs, `/proc/self/fd/${fd}`);

        if (openedPath == null || isOutRoot(openedPath, realRoot)) {
          return false;
        }
      }

      // Koa response.
      const { response } = context;

      // Setup headers.
      await this.#setupHeaders(context, path, stats);

      // Conditional get support.
      if (isConditionalGET(context)) {
        // Request precondition failed.
        if (isPreconditionFailed(context)) {
          return context.throw(412);
        }

        // Request fresh (304).
        if (request.fresh) {
          // Set status.
          response.status = 304;
          // Set body null.
          response.body = null;

          // File found.
          return true;
        }
      }

      // Head request.
      if (method === 'HEAD') {
        // Set Content-Length, koa keeps it and sends no body for HEAD.
        response.length = stats.size;

        // File found.
        return true;
      }

      // Parsed ranges.
      const ranges = parseRanges(context, stats);

      // 416
      if (ranges === -1) {
        // koa strips all response headers on error, pass Content-Range via err.headers.
        return context.throw(416, {
          headers: {
            'Content-Range': `bytes */${stats.size}`
          }
        });
      }

      // Set response body.
      response.body = new ReadStream(fd, ranges, {
        fs: options.fs,
        highWaterMark: await options.highWaterMark(path, stats)
      });

      fileDescriptor = null;

      // File found.
      return true;
    } finally {
      if (fileDescriptor != null) {
        await close(options.fs, fileDescriptor);
      }
    }
  }
}
