import chalk from 'chalk';
import { Command } from 'commander';

import type { PCSMediaListType } from '../services/pcs';
import { relativeLabel, renderFileList } from '../utils/display';
import { parseOrder, validateIntegerOption } from '../utils/options';
import { isJsonMode, printJson } from '../utils/output';

function resolveMediaType(value: string): PCSMediaListType {
  switch (value) {
    case 'images':
    case 'imagelist':
      return 'imagelist';
    case 'videos':
    case 'videolist':
      return 'videolist';
    case 'docs':
    case 'doclist':
      return 'doclist';
    case 'torrents':
    case 'btlist':
      return 'btlist';
    default:
      throw new Error(`Invalid media type: ${value}. Expected one of: images, videos, docs, torrents`);
  }
}

export const mediaCommand = new Command('media')
  .description('list files by media type')
  .argument('<type>', 'media type: images, videos, docs, torrents')
  .option('-d, --dir <path>', 'parent directory', '/')
  .option('--page <number>', 'page number (from 1)', Number)
  .option('-n, --num <number>', 'items per page', Number)
  .option('--order <field>', 'sort field: name, time, size')
  .option('--desc', 'sort descending')
  .option('--no-recursive', 'list current directory only')
  .option('-t --token <token>', 'access token')
  .action(async (type, options, command) => {
    const { pcs } = command;
    const mediaType = resolveMediaType(type);
    const order = parseOrder(options.order);
    validateIntegerOption('page', options.page, { min: 1 });
    validateIntegerOption('num', options.num, { min: 1 });

    const files = await pcs.mediaList(mediaType, {
      parentPath: options.dir,
      page: options.page,
      num: options.num,
      order,
      desc: options.desc,
      recursion: options.recursive,
    });
    if (isJsonMode(command)) {
      printJson(files);
      return;
    }

    if (files.length === 0) {
      console.log(chalk.yellow('No matching files'));
      return;
    }

    console.log(renderFileList(files, (item) => relativeLabel(pcs, item)));
  });
