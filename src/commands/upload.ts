import { statSync } from 'node:fs';
import { basename, isAbsolute, join } from 'node:path';

import chalk from 'chalk';
import { Command } from 'commander';
import { glob } from 'glob';

import { UPLOAD_SLICE_SIZE } from '../services/pcs';
import type { PCSPrecreateResponse, PCSSliceUploadResponse, PCSUploadCreateResponse } from '../services/pcs';
import { computeFileSliceMd5s } from '../utils/md5';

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
): Promise<void> {
  const fileStat = statSync(file);
  const target = join(remote, isAbsolute(file) ? basename(file) : file);
  const ondup = options.ondup ?? 'overwrite';
  const sliceSize = options.sliceSize ?? UPLOAD_SLICE_SIZE;

  if (options.forceSlice !== true && fileStat.size <= sliceSize) {
    console.log(`${chalk.blueBright('==>')} Uploading ${file}`);
    await pcs.upload(file, target, ondup);
    return;
  }

  const localMd5s = await computeFileSliceMd5s(file, sliceSize, fileStat.size);
  console.log(`${chalk.blueBright('==>')} Uploading ${file} (${localMd5s.length} slices)`);
  const rtype = rtypeOf(ondup);
  const pre = await pcs.precreate(target, fileStat.size, localMd5s, { rtype });

  if (pre.return_type === 2) {
    console.log(`${chalk.green('Uploaded')} ${file} (rapid upload)`);
    return;
  }

  // An empty block_list from precreate means slice 0 only, not "nothing to upload".
  let pending = pre.block_list;
  if (pending === undefined) {
    pending = localMd5s.map((_, index) => index);
  } else if (pending.length === 0) {
    pending = [0];
  }

  const remoteMd5s = [...localMd5s];
  for (const index of pending) {
    if (localMd5s[index] === undefined) {
      throw new Error(`precreate requested unknown slice ${index}`);
    }
    const start = index * sliceSize;
    const endExclusive = Math.min(start + sliceSize, fileStat.size);
    // oxlint-disable-next-line no-await-in-loop
    const uploaded = await pcs.sliceUpload(target, pre.uploadid, index, file, start, endExclusive);
    if (uploaded.md5 !== '') {
      remoteMd5s[index] = uploaded.md5;
    }
  }

  await pcs.createFile(target, fileStat.size, pre.uploadid, remoteMd5s, { rtype });
  console.log(`${chalk.green('Uploaded')} ${file}`);
}

export const uploadCommand = new Command('upload')
  .description('upload local file')
  .argument('[pattern]', 'glob pattern', '*')
  .argument('[remote]', 'remote path', '/')
  .option('-t --token [token]', 'access token')
  .option('--ondup <strategy>', 'duplicate strategy: fail, newcopy, overwrite', 'overwrite')
  .option('--force-slice', 'force three-step slice upload for small files')
  .action(async (pattern, remote, options, { pcs }) => {
    const { ondup } = options;
    if (!isUploadOndup(ondup)) {
      throw new Error(`Invalid ondup strategy: ${ondup}. Expected one of: fail, newcopy, overwrite`);
    }

    const files = await glob(pattern, {
      nodir: true,
    });
    for (const file of files) {
      // oxlint-disable-next-line no-await-in-loop
      await uploadLocalFile(pcs, file, remote, { ondup, forceSlice: options.forceSlice === true });
    }
  });
