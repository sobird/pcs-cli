import { Command } from 'commander';

export const metaCommand = new Command('meta')
  .description('get path meta')
  .argument('[path]', 'meta path', '/')
  .option('-t --token [token]', 'access token')
  .action(async (path, options, { pcs }) => {
    const { list } = await pcs.meta(path);
    console.log(list[0]);
  });
