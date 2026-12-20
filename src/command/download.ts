import { join, sep } from 'node:path/posix';

import chalk from 'chalk';
import { Command } from 'commander';

export interface DownloadablePCS {
  list: (path: string) => Promise<{ list: { path: string; isdir: 0 | 1 }[] }>;
  download: (path: string, local: string) => Promise<void>;
  normalize: (path: string) => string;
}

export async function downloadPath(pcs: DownloadablePCS, remote: string, local: string): Promise<void> {
  const { list } = await pcs.list(remote);

  for (const file of list) {
    if (file.isdir === 1) {
      // eslint-disable-next-line no-await-in-loop
      await downloadPath(pcs, pcs.normalize(file.path), local);
    } else {
      const localFilename = join(local, pcs.normalize(file.path));

      console.log(`${chalk.blueBright('==>')} Downloading ${chalk.green(localFilename)}`);
      // eslint-disable-next-line no-await-in-loop
      await pcs.download(file.path, localFilename);
    }
  }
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
