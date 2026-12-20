import chalk from 'chalk';
import { Command } from 'commander';

import { isJsonMode, printJson } from '../utils/output';

export const renameCommand = new Command('rename')
  .description('rename remote file or directory')
  .argument('<path>', 'remote path')
  .argument('<newname>', 'new name')
  .option('-t --token <token>', 'access token')
  .action(async (path, newname, options, command) => {
    const { pcs } = command;
    const result = await pcs.rename(path, newname);
    if (isJsonMode(command)) {
      printJson(result);
      return;
    }
    console.log(`${chalk.green('Renamed')} ${path} -> ${newname}`);
  });
