import bytes from 'bytes';
import chalk from 'chalk';
import { Command } from 'commander';
import Progress from 'progress';

import { isJsonMode, printJson } from '../utils/output';

export const quotaCommand = new Command('quota')
  .description('check your pcs status')
  .option('-t --token [token]', 'access token')
  .action(async (options, command) => {
    const { pcs } = command;
    const result = await pcs.quota();
    if (isJsonMode(command)) {
      printJson(result);
      return;
    }

    const { quota, used } = result;
    if (process.stdout.isTTY !== true) {
      const percent = quota > 0 ? Math.round((used / quota) * 100) : 0;
      console.log(`${bytes(used)}/${bytes(quota)} ${percent}%`);
      return;
    }

    const bar = new Progress(':bar :used/:quota :percent', {
      complete: '█',
      incomplete: chalk.green('░'),
      width: 30,
      total: quota,
    });
    bar.tick(used, {
      used: bytes(used),
      quota: bytes(quota),
    });
    console.log('');
  });
