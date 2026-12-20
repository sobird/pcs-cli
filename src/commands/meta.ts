import { Command } from 'commander';

import type { PCSFileMetaItem } from '../services/pcs';
import { formatBytes } from '../utils/bytes';
import { decodePath, formatTimestamp } from '../utils/display';
import { isJsonMode, printJson } from '../utils/output';

export function formatMeta(meta: PCSFileMetaItem): string {
  const lines: string[] = [`fs_id: ${String(meta.fs_id)}`];
  const path = meta.path ?? meta.server_filename ?? meta.filename;
  if (path !== undefined) {
    lines.push(`path: ${decodePath(path)}`);
  }
  if (meta.size !== undefined) {
    lines.push(`size: ${formatBytes(meta.size)}`);
  }
  if (meta.md5 !== undefined) {
    lines.push(`md5: ${meta.md5}`);
  }
  if (meta.server_mtime !== undefined) {
    lines.push(`mtime: ${formatTimestamp(meta.server_mtime)}`);
  }
  if (meta.dlink !== undefined) {
    lines.push(`dlink: ${meta.dlink}`);
  }
  return lines.join('\n');
}

export const metaCommand = new Command('meta')
  .description('get file meta by path')
  .argument('[path]', 'meta path', '/')
  .option('--dlink', 'include download link')
  .option('-t --token <token>', 'access token')
  .action(async (path, options, command) => {
    const { pcs } = command;
    const meta = await pcs.fileMeta(path, { dlink: options.dlink === true });
    if (isJsonMode(command)) {
      printJson(meta);
      return;
    }
    console.log(formatMeta(meta));
  });
