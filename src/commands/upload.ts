import { statSync } from 'node:fs';
import { basename, isAbsolute, join } from 'node:path';

import chalk from 'chalk';
import { Command } from 'commander';
import { glob } from 'glob';

import { UPLOAD_SLICE_SIZE } from '../services/pcs';
import type { PCSPrecreateResponse, PCSSliceUploadResponse, PCSUploadCreateResponse } from '../services/pcs';
import { computeFileMd5s } from '../utils/md5';
import { type RetryOptions, withRetry } from '../utils/retry';

export type UploadOndup = 'fail' | 'newcopy' | 'overwrite';

export function isUploadOndup(value: string): value is UploadOndup {
  return value === 'fail' || value === 'newcopy' || value === 'overwrite';
}

export interface UploadablePCS {
  upload: (localPath: string, path: string, ondup?: string, type?: string) => Promise<{ md5: string }>;
  precreate: (
    path: string,
    size: number,
    blockList: string[],
    options?: { rtype?: 0 | 1 | 2 | 3 },
  ) => Promise<PCSPrecreateResponse>;
  sliceUpload: (
    path: string,
    uploadid: string,
    partseq: number,
    localPath: string,
    start: number,
    endExclusive: number,
  ) => Promise<PCSSliceUploadResponse>;
  createFile: (
    path: string,
    size: number,
    uploadid: string,
    blockList: string[],
    options?: { rtype?: 0 | 1 | 2 | 3 },
  ) => Promise<PCSUploadCreateResponse>;
}

export interface UploadLocalOptions {
  sliceSize?: number;
  forceSlice?: boolean;
  ondup?: UploadOndup;
  quiet?: boolean;
  sliceConcurrency?: number;
  retry?: RetryOptions;
  /** Precomputed per-slice MD5s (avoids re-reading the file before slice upload). */
  sliceMd5s?: string[];
}

export interface UploadLocalResult {
  md5?: string;
}

export function rtypeOf(ondup: UploadOndup): 0 | 1 | 3 {
  if (ondup === 'overwrite') {
    return 3;
  }
  if (ondup === 'newcopy') {
    return 1;
  }
  return 0;
}

export async function uploadLocalFile(
  pcs: UploadablePCS,
  file: string,
  remote: string,
  options: UploadLocalOptions = {},
): Promise<UploadLocalResult> {
  const fileStat = statSync(file);
  const target = join(remote, isAbsolute(file) ? basename(file) : file);
  const ondup = options.ondup ?? 'overwrite';
  const sliceSize = options.sliceSize ?? UPLOAD_SLICE_SIZE;
  const log = (message: string): void => {
    if (options.quiet !== true) {
      console.log(message);
    }
  };

  if (options.forceSlice !== true && fileStat.size <= sliceSize) {
    log(`${chalk.blueBright('==>')} Uploading ${file}`);
    const response = await withRetry(() => pcs.upload(file, target, ondup), options.retry);
    return { md5: response.md5 };
  }

  let localMd5s: string[];
  let wholeMd5: string | undefined;
  if (options.sliceMd5s !== undefined) {
    localMd5s = options.sliceMd5s;
  } else {
    const computed = await computeFileMd5s(file, sliceSize, fileStat.size);
    localMd5s = computed.slices;
    wholeMd5 = computed.md5;
  }
  log(`${chalk.blueBright('==>')} Uploading ${file} (${localMd5s.length} slices)`);
  const rtype = rtypeOf(ondup);
  const pre = await withRetry(() => pcs.precreate(target, fileStat.size, localMd5s, { rtype }), options.retry);

  if (pre.return_type === 2) {
    log(`${chalk.green('Uploaded')} ${file} (rapid upload)`);
    return { md5: wholeMd5 };
  }

  // An empty block_list from precreate means slice 0 only, not "nothing to upload".
  let pending = pre.block_list;
  if (pending === undefined) {
    pending = localMd5s.map((_, index) => index);
  } else if (pending.length === 0) {
    pending = [0];
  }

  const remoteMd5s = [...localMd5s];
  const uploadSlice = async (index: number): Promise<void> => {
    if (localMd5s[index] === undefined) {
      throw new Error(`precreate requested unknown slice ${index}`);
    }
    const start = index * sliceSize;
    const endExclusive = Math.min(start + sliceSize, fileStat.size);
    const uploaded = await withRetry(
      () => pcs.sliceUpload(target, pre.uploadid, index, file, start, endExclusive),
      options.retry,
    );
    if (uploaded.md5 !== '') {
      remoteMd5s[index] = uploaded.md5;
    }
  };

  const concurrency = Math.max(1, Math.floor(options.sliceConcurrency ?? 1));
  if (concurrency === 1 || pending.length <= 1) {
    for (const index of pending) {
      // oxlint-disable-next-line no-await-in-loop
      await uploadSlice(index);
    }
  } else {
    const queue = [...pending];
    const worker = async (): Promise<void> => {
      while (queue.length > 0) {
        const index = queue.shift();
        if (index === undefined) {
          return;
        }
        // oxlint-disable-next-line no-await-in-loop
        await uploadSlice(index);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
  }

  const created = await withRetry(
    () => pcs.createFile(target, fileStat.size, pre.uploadid, remoteMd5s, { rtype }),
    options.retry,
  );
  log(`${chalk.green('Uploaded')} ${file}`);
  return { md5: created.md5 ?? wholeMd5 };
}

export const uploadCommand = new Command('upload')
  .description('upload local file')
  .argument('[pattern]', 'glob pattern', '*')
  .argument('[remote]', 'remote path', '/')
  .option('-t --token <token>', 'access token')
  .option('--ondup <strategy>', 'duplicate strategy: fail, newcopy, overwrite', 'overwrite')
  .option('--force-slice', 'force three-step slice upload for small files')
  .option('--concurrency <number>', 'concurrent slice uploads', Number, 1)
  .action(async (pattern, remote, options, { pcs }) => {
    const { ondup } = options;
    if (!isUploadOndup(ondup)) {
      throw new Error(`Invalid ondup strategy: ${ondup}. Expected one of: fail, newcopy, overwrite`);
    }
    if (!Number.isInteger(options.concurrency) || options.concurrency < 1) {
      throw new Error('concurrency must be a positive integer');
    }

    const files = await glob(pattern, {
      nodir: true,
    });
    if (files.length === 0) {
      throw new Error(`No files match pattern: ${pattern}`);
    }
    for (const file of files) {
      // oxlint-disable-next-line no-await-in-loop
      await uploadLocalFile(pcs, file, remote, {
        ondup,
        forceSlice: options.forceSlice === true,
        sliceConcurrency: options.concurrency,
      });
    }
  });
