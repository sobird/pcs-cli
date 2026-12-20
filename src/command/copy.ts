import chalk from 'chalk';
import { Command } from 'commander';

import { isOndupStrategy } from '../services/pcs';

export const copyCommand = new Command('copy')
  .alias('cp')
  .description('copy remote file or directory')
  .argument('<source>', 'source remote path')
  .argument('<dest>', 'destination remote directory')
  .option('-n, --newname <name>', 'new name')
  .option('--ondup <strategy>', 'duplicate strategy: fail, newcopy, overwrite, skip')
  .option('-t --token <token>', 'access token')
  .action(async (source, dest, options, { pcs }) => {
    const { ondup } = options;
    if (ondup !== undefined && !isOndupStrategy(ondup)) {
      throw new Error(`Invalid ondup strategy: ${ondup}. Expected one of: fail, newcopy, overwrite, skip`);
    }

    await pcs.copy(source, dest, { newname: options.newname, ondup });
    console.log(`${chalk.green('Copied')} ${source} -> ${dest}`);
  });
