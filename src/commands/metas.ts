import { Command } from 'commander';

import type { PCSFileMetaItem } from '../services/pcs';
import { printJson } from '../utils/output';

interface MetasOptions {
  dlink?: boolean;
  thumb?: boolean;
  extra?: boolean;
}

export interface MetasPCS {
  fileMetas: (fsids: number[], options?: MetasOptions) => Promise<{ list?: PCSFileMetaItem[] }>;
}

const METAS_BATCH_SIZE = 100;

export async function fetchFileMetas(
  pcs: MetasPCS,
  ids: number[],
  options: MetasOptions = {},
): Promise<PCSFileMetaItem[]> {
  const all: PCSFileMetaItem[] = [];
  for (let start = 0; start < ids.length; start += METAS_BATCH_SIZE) {
    const batch = ids.slice(start, start + METAS_BATCH_SIZE);
    // oxlint-disable-next-line no-await-in-loop
    const result = await pcs.fileMetas(batch, options);
    all.push(...(result.list ?? []));
  }
  return all;
}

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

    const items = await fetchFileMetas(pcs, ids, {
      dlink: options.dlink,
      thumb: options.thumb,
      extra: options.extra,
    });
    printJson(items);
  });
