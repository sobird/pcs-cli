import { cancel, confirm, isCancel } from '@clack/prompts';
import chalk from 'chalk';
import { Command } from 'commander';

import { isJsonMode, printJson } from '../utils/output';

export interface ExistsPCS {
  exists: (path: string) => Promise<boolean>;
}

export async function findMissingPaths(pcs: ExistsPCS, remotes: string[]): Promise<string[]> {
  const checks = await Promise.all(remotes.map(async (remote) => ({ remote, exists: await pcs.exists(remote) })));
  return checks.filter((check) => !check.exists).map((check) => check.remote);
}

export const deleteCommand = new Command('delete')
  .alias('rm')
  .description('delete remote file(s)')
  .argument('<remote...>', 'remote paths')
  .option('-t --token <token>', 'access token')
  .action(async (remotes, options, command) => {
    const { pcs } = command;
    const missing = await findMissingPaths(pcs, remotes);
    if (missing.length > 0) {
      throw new Error(`Path does not exist: ${missing.join(', ')}`);
    }

    if (remotes.some((remote) => pcs.resolve(remote) === pcs.resolve('/'))) {
      console.log(
        chalk.redBright('You are about to delete the root directory of the application, which will lose all data'),
      );
      const shouldContinue = await confirm({
        message: 'Are you sure you want to continue?',
        initialValue: false,
      });

      if (isCancel(shouldContinue)) {
        cancel('Delete cancelled');
        return;
      }
      if (!shouldContinue) {
        return;
      }
    }

    const result = await pcs.deleteMany(remotes);
    if (isJsonMode(command)) {
      printJson(result);
      return;
    }
    console.log(`${chalk.green('Deleted')} ${remotes.join(', ')}`);
  });
