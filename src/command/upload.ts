/* eslint-disable no-await-in-loop */
import {
  mkdirSync, mkdtempSync, rmSync, statSync,
} from 'node:fs';
import os from 'node:os';
import { join, sep } from 'node:path';

import chalk from 'chalk';
import { Command } from 'commander';
import { glob } from 'glob';

import { splitFile } from '../utils';

import type { PCSUploadResponse } from '../services/pcs';

export interface UploadablePCS {
  upload: (localPath: string, path: string, ondup?: string, type?: string) => Promise<PCSUploadResponse>;
  createSuperFile: (path: string, param: object) => Promise<unknown>;
}

export async function uploadLocalFile(
  pcs: UploadablePCS,
  file: string,
  remote: string,
  bytes: number,
  tempRoot: string = os.tmpdir(),
): Promise<void> {
  const fileStat = statSync(file);

  if (Number.isInteger(bytes) && fileStat.size > bytes) {
    mkdirSync(tempRoot, { recursive: true });
    const workDir = mkdtempSync(join(tempRoot, 'pcs-cli-'));
    try {
      const pieces = await splitFile(file, bytes, workDir);
      const blocks: string[] = [];

      console.log(`${chalk.blueBright('==>')} Uploading ${file} (split into ${pieces.length} parts)`);

      for (const piece of pieces) {
        const { md5 } = await pcs.upload(piece, '', 'overwrite', 'tmpfile');
        blocks.push(md5);
      }
      await pcs.createSuperFile(join(remote, file), {
        block_list: blocks,
      });
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
    return;
  }

  console.log(`${chalk.blueBright('==>')} Uploading ${file}`);
  await pcs.upload(file, join(remote, file), 'overwrite');
}

export const uploadCommand = new Command('upload')
  .description('upload local file')
  .argument('[pattern]', 'glob pattern', '*')
  .argument('[remote]', 'remote path', sep)
  .option('-t --token [token]', 'access token')
  .option('-b --bytes <number>', 'split upload bytes size', Number, 1073741824)
  .action(async (pattern, remote, options, { pcs }) => {
    const files = await glob(pattern, {
      nodir: true,
    });
    const { bytes } = options;
    const temp = join(os.tmpdir(), 'pcs-cli');

    for (const file of files) {
      await uploadLocalFile(pcs, file, remote, bytes, temp);
    }
  });
