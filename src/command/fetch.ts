import { Command } from 'commander';

export const fetchCommand = new Command('fetch')
  .description('offline download')
  .argument('<url>', 'source url')
  .argument('[remote]', 'remote path', '.')
  .option('-t --token <token>', 'access token')
  .action(async (source, remote, options, { pcs }) => {
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    await pcs.fetch(source, remote);
  });
