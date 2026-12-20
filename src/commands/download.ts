import { statSync } from 'node:fs';
import { basename, join, sep } from 'node:path/posix';

import chalk from 'chalk';
import { Command } from 'commander';

import { decodePath } from '../utils/display';

const LIST_PAGE_SIZE = 1000;

export interface DownloadListingItem {
  path: string;
  isdir: 0 | 1;
  fs_id?: number;
  md5?: string;
}

export interface DownloadFileMeta {
  fsId?: number;
  md5?: string;
}

export interface DownloadablePCS {
  list: (path: string, options?: { start?: number; limit?: number }) => Promise<{ list: DownloadListingItem[] }>;
  fileMeta?: (path: string) => Promise<{ isdir?: 0 | 1 }>;
  download: (path: string, local: string, meta?: DownloadFileMeta) => Promise<void>;
  normalize: (path: string) => string;
}

function isExistingDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function localFileTarget(pcs: DownloadablePCS, remote: string, local: string): string {
  if (isExistingDirectory(local)) {
    return join(local, decodePath(basename(pcs.normalize(remote))));
  }
  if (local.endsWith(sep)) {
    return join(local, decodePath(basename(pcs.normalize(remote))));
  }
  return local;
}

async function listAllFiles(pcs: DownloadablePCS, remote: string): Promise<DownloadListingItem[]> {
  const all: DownloadListingItem[] = [];
  let start = 0;

  for (;;) {
    // oxlint-disable-next-line no-await-in-loop
    const { list } = await pcs.list(remote, { start, limit: LIST_PAGE_SIZE });
    all.push(...list);
    if (list.length < LIST_PAGE_SIZE) {
      return all;
    }
    start += LIST_PAGE_SIZE;
  }
}

async function downloadDirectory(pcs: DownloadablePCS, remote: string, local: string): Promise<void> {
  const list = await listAllFiles(pcs, remote);

  for (const file of list) {
    if (file.isdir === 1) {
      await downloadDirectory(pcs, pcs.normalize(file.path), local);
    } else {
      const localFilename = join(local, decodePath(pcs.normalize(file.path)));

      console.log(`${chalk.blueBright('==>')} Downloading ${chalk.green(localFilename)}`);
      await pcs.download(file.path, localFilename, { fsId: file.fs_id, md5: file.md5 });
    }
  }
}

export async function downloadPath(pcs: DownloadablePCS, remote: string, local: string): Promise<void> {
  if (pcs.fileMeta !== undefined) {
    let isDirectory = true;
    try {
      const meta = await pcs.fileMeta(remote);
      isDirectory = meta.isdir === 1;
    } catch {
      // fileMeta does not support directories, so a failure means "treat as directory".
    }

    if (!isDirectory) {
      const localFilename = localFileTarget(pcs, remote, local);
      console.log(`${chalk.blueBright('==>')} Downloading ${chalk.green(localFilename)}`);
      await pcs.download(remote, localFilename);
      return;
    }
  }

  await downloadDirectory(pcs, remote, local);
}

export const downloadCommand = new Command('download')
  .alias('dl')
  .description('download remote file')
  .argument('[remote]', 'remote path', sep)
  .argument('[local]', 'local path', '.')
  .option('-t --token <token>', 'access token')
  .action(async (remote, local, options, { pcs }) => {
    await downloadPath(pcs, remote, local);
  });
