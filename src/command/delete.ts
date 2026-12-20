import chalk from 'chalk';
import { Command } from 'commander';
import prompts from 'prompts';

export const deleteCommand = new Command('delete')
  .alias('rm')
  .description('delete remote file(s)')
  .argument('<remote...>', 'remote paths')
  .option('-t --token <token>', 'access token')
  .action(async (remotes, options, { pcs }) => {
    if (remotes.some((remote) => pcs.resolve(remote) === pcs.resolve('/'))) {
      console.log(
        chalk.redBright('You are about to delete the root directory of the application, which will lose all data'),
      );
      const { confirm } = (await prompts({
        type: 'confirm',
        name: 'confirm',
        message: 'Are you sure you want to continue?',
        initial: false,
      })) as { confirm?: boolean };

      if (!confirm) {
        return;
      }
    }

    await pcs.deleteMany(remotes);
    console.log(`${chalk.green('Deleted')} ${remotes.join(', ')}`);
  });
