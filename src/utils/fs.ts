/**
 * @module fs
 */

import { PathLike, Stats } from 'node:fs';

type Position = number | bigint | null;

type OpenMode = string | number | undefined;

interface Callback<T extends unknown[] = []> {
  (error?: Error | null, ...rest: T): void;
}

export interface FileSystem {
  close(fd: number, callback?: Callback): void;
  fstat(fd: number, callback: Callback<[stats: Stats]>): void;
  read<T extends ArrayBufferView>(
    fd: number,
    buffer: T,
    offset: number,
    length: number,
    position: Position,
    callback: Callback<[bytesRead: number, buffer: T]>
  ): void;
  realpath(path: PathLike, callback: Callback<[resolvedPath: string]>): void;
  open(path: PathLike, flags: OpenMode, callback: Callback<[fd: number]>): void;
}

export function realpath(fs: FileSystem, path: string): Promise<string | null> {
  return new Promise(resolve => {
    fs.realpath(path, (error, resolvedPath) => {
      resolve(error != null ? null : resolvedPath);
    });
  });
}

export function open(fs: FileSystem, path: string, flags: number): Promise<number | null> {
  return new Promise(resolve => {
    fs.open(path, flags, (error, fd) => {
      resolve(error != null ? null : fd);
    });
  });
}

export function fstat(fs: FileSystem, fd: number): Promise<Stats | null> {
  return new Promise(resolve => {
    fs.fstat(fd, (error, stats) => {
      resolve(error != null ? null : stats);
    });
  });
}

export function close(fs: FileSystem, fd: number): Promise<void> {
  return new Promise((resolve, reject) => {
    fs.close(fd, error => {
      if (error != null) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}
