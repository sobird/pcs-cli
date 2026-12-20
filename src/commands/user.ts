import chalk from 'chalk';
import { Command } from 'commander';

import { isJsonMode, printJson } from '../utils/output';

export const userCommand = new Command('user')
  .alias('whoami')
  .description('get current user info')
  .option('-t --token [token]', 'access token')
  .action(async (options, command) => {
    const { pcs } = command;
    const info = await pcs.userInfo();
    if (isJsonMode(command)) {
      printJson(info);
      return;
    }

    const displayName = info.netdisk_name || info.baidu_name || `用户 ${info.uk}`;
    console.log(`${chalk.gray('name:')} ${displayName}`);
    console.log(`${chalk.gray('baidu_name:')} ${info.baidu_name}`);
    console.log(`${chalk.gray('uk:')} ${info.uk}`);
    console.log(`${chalk.gray('vip_type:')} ${info.vip_type}`);
  });
