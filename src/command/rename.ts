import chalk from 'chalk';
import { Command } from 'commander';

export const renameCommand = new Command('rename')
  .description('rename remote file or directory')
  .argument('<path>', 'remote path')
  .argument('<newname>', 'new name')
  .option('-t --token <token>', 'access token')
  .action(async (path, newname, options, { pcs }) => {
    await pcs.rename(path, newname);
    console.log(`${chalk.green('Renamed')} ${path} -> ${newname}`);
  });
