import { Command } from 'commander';

import { isJsonMode, printJson } from '../utils/output';

export const metaCommand = new Command('meta')
  .description('get path meta')
  .argument('[path]', 'meta path', '/')
  .option('-t --token [token]', 'access token')
  .action(async (path, options, command) => {
    const { pcs } = command;
    const { list } = await pcs.meta(path);
    if (isJsonMode(command)) {
      printJson(list[0]);
      return;
    }
    console.log(list[0]);
  });
