import { progress } from '@clack/prompts';
import { Command } from 'commander';

import { formatBytes } from '../utils/bytes';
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
    const percent = quota > 0 ? Math.round((used / quota) * 100) : 0;
    const label = `${formatBytes(used)}/${formatBytes(quota)} ${percent}%`;
    if (process.stdout.isTTY !== true) {
      console.log(label);
      return;
    }

    const bar = progress({ max: quota > 0 ? quota : 1, size: 30 });
    bar.start(label);
    bar.advance(used, label);
    bar.stop(label);
  });
