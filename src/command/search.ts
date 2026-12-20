import chalk from 'chalk';
import { Command } from 'commander';

import { relativeLabel, renderFileList } from '../utils/display';

export const searchCommand = new Command('search')
  .description('search remote files by keyword')
  .argument('<key>', 'search keyword')
  .option('-d, --dir <path>', 'search directory', '/')
  .option('-c, --category <number>', 'file category (1-7)', Number)
  .option('--no-recursive', 'search current directory only')
  .option('-t --token <token>', 'access token')
  .action(async (key, options, { pcs }) => {
    const { list, has_more: hasMore } = await pcs.search(key, {
      dir: options.dir,
      category: options.category,
      recursion: options.recursive,
    });

    if (list.length === 0) {
      console.log(chalk.yellow('No matching files'));
      return;
    }

    console.log(renderFileList(list, (item) => relativeLabel(pcs, item)));
    if (hasMore === 1) {
      console.log(chalk.yellow('Results truncated by the platform (max 500); narrow the search range or category.'));
    }
  });
