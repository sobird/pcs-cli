import { Command } from 'commander';

import { isJsonMode, printJson } from '../utils/output';

export const metaCommand = new Command('meta')
  .description('get file meta by path')
  .argument('[path]', 'meta path', '/')
  .option('--dlink', 'include download link')
  .option('-t --token [token]', 'access token')
  .action(async (path, options, command) => {
    const { pcs } = command;
    const meta = await pcs.fileMeta(path, { dlink: options.dlink === true });
    if (isJsonMode(command)) {
      printJson(meta);
      return;
    }
    console.log(meta);
  });
