import chalk from 'chalk';
import { Command } from 'commander';

export const mkdirCommand = new Command('mkdir')
  .description('create remote directory')
  .argument('<path>', 'remote path')
  .option('--rtype <number>', 'duplicate strategy: 0 fail (default), 1 auto rename', Number)
  .option('-t --token <token>', 'access token')
  .action(async (path, options, { pcs }) => {
    const result = await pcs.mkdir(path, { rtype: options.rtype });
    console.log(`${chalk.blueBright('==>')} Created ${result.path ?? pcs.resolve(path)}`);
  });
