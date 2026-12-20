import { Command } from 'commander';

import { printJson } from '../utils/output';

export const metasCommand = new Command('metas')
  .description('query file info by fsid(s)')
  .argument('<fsids...>', 'file fsid(s)')
  .option('--dlink', 'include download link')
  .option('--thumb', 'include thumbnails')
  .option('--extra', 'include extra info')
  .option('-t --token <token>', 'access token')
  .action(async (fsids, options, command) => {
    const { pcs } = command;
    const ids = fsids.map((value) => {
      const id = Number(value);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error(`Invalid fsid: ${value}`);
      }
      return id;
    });

    const result = await pcs.fileMetas(ids, {
      dlink: options.dlink,
      thumb: options.thumb,
      extra: options.extra,
    });
    printJson(result.list ?? []);
  });
