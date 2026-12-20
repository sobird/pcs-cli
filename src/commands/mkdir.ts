import chalk from 'chalk';
import { Command } from 'commander';

import { isJsonMode, printJson } from '../utils/output';

export const mkdirCommand = new Command('mkdir')
  .description('create remote directory')
  .argument('<path>', 'remote path')
  .option('--rtype <number>', 'duplicate strategy: 0 fail (default), 1 auto rename', Number)
  .option('-t --token <token>', 'access token')
  .action(async (path, options, command) => {
    const { pcs } = command;
    const result = await pcs.mkdir(path, { rtype: options.rtype });
    if (isJsonMode(command)) {
      printJson(result);
      return;
    }
    console.log(`${chalk.blueBright('==>')} Created ${result.path ?? pcs.resolve(path)}`);
  });
