#!/usr/bin/env node

import chalk from 'chalk';
import { Command } from 'commander';

import { version } from '../package.json';
import {
  initCommand,
  deleteCommand,
  downloadCommand,
  listCommand,
  metaCommand,
  quotaCommand,
  refreshCommand,
  uploadCommand,
  completionCommand,
  searchCommand,
  mkdirCommand,
  moveCommand,
  copyCommand,
  renameCommand,
  userCommand,
  categoryCommand,
  mediaCommand,
  semanticCommand,
  metasCommand,
  backupCommand,
} from './commands';
import { PCSClient } from './services/pcs';
import { readConfig, tokenExpiryWarning } from './utils/config';
import { CREATE_APP_URL, APP_LIST_URL } from './utils/constants';
import { handleError } from './utils/error';
import { link } from './utils/link';

declare module 'commander' {
  interface Command {
    pcs: PCSClient;
  }
}

const program = new Command('pcs')

  .description(
    `${chalk.bold('Baidu Personal Cloud Storage Scaffold')}.\n\nYou can get app key by visit ${chalk.blue.underline(link(CREATE_APP_URL, CREATE_APP_URL))}.\nIf you have already created an app, you can visit ${chalk.blue.underline(link(APP_LIST_URL, APP_LIST_URL))} and get it in your app's info.`,
  )
  .option('--json', 'output JSON for scripts')
  .version(version)
  .hook('preAction', async (thisCommand, actionCommand) => {
    const actionCommandName = actionCommand.name();
    if (actionCommandName === 'init' || actionCommandName === 'completion') {
      return;
    }

    let config;
    try {
      config = await readConfig();
    } catch (err) {
      if (
        err instanceof Error &&
        err.cause instanceof Error &&
        (err.cause as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        throw new Error(chalk.redBright('Please use the "pcs init" command to initialize'), { cause: err });
      }
      throw err;
    }

    if (actionCommandName === 'refresh') {
      actionCommand.setOptionValue('key', actionCommand.getOptionValue('key') ?? config.key);
      actionCommand.setOptionValue('secret', actionCommand.getOptionValue('secret') ?? config.secret);
      actionCommand.setOptionValue(
        'refreshToken',
        actionCommand.getOptionValue('refreshToken') ?? config.refresh_token,
      );
      return;
    }

    const warning = tokenExpiryWarning(config);
    if (warning !== undefined) {
      console.error(chalk.yellow(warning));
    }

    const token = actionCommand.getOptionValue('token') as string | undefined;
    actionCommand.pcs = new PCSClient(config.name, token ?? config.access_token);
  });

program
  .addCommand(initCommand)
  .addCommand(listCommand)
  .addCommand(metaCommand)
  .addCommand(quotaCommand)
  .addCommand(deleteCommand)
  .addCommand(uploadCommand)
  .addCommand(refreshCommand)
  .addCommand(downloadCommand)
  .addCommand(searchCommand)
  .addCommand(mkdirCommand)
  .addCommand(moveCommand)
  .addCommand(copyCommand)
  .addCommand(renameCommand)
  .addCommand(userCommand)
  .addCommand(categoryCommand)
  .addCommand(mediaCommand)
  .addCommand(semanticCommand)
  .addCommand(metasCommand)
  .addCommand(backupCommand)
  .addCommand(completionCommand);

program.exitOverride();

try {
  await program.parseAsync(process.argv);
} catch (error) {
  handleError(error);
}
