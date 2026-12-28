/**
 * @module fs
 */

import type { PathLike, Stats } from 'node:fs';

type Callback<T extends unknown[] = []> = (
  // Error, or null if successful.
  error: NodeJS.ErrnoException | null,
  // Additional callback arguments.
  ...args: T
) => void;

export interface FileSystem {
  close(fd: number, callback: Callback): void;
  read<T extends ArrayBufferView>(
    fd: number,
    buffer: T,
    offset: number,
    length: number,
    position: number | null,
    callback: Callback<[bytesRead: number, buffer: T]>
  ): void;
  fstat(fd: number, callback: Callback<[stats: Stats]>): void;
  open(path: PathLike, flags: string | number, callback: Callback<[fd: number]>): void;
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
