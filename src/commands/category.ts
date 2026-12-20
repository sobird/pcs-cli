import chalk from 'chalk';
import { Command } from 'commander';

import { relativeLabel, renderFileList } from '../utils/display';
import { isJsonMode, printJson } from '../utils/output';

function validateCategory(value: string): void {
  if (!/^[1-7](,[1-7])*$/u.test(value)) {
    throw new Error(
      'category must be 1-7 (comma separated): 1 video, 2 audio, 3 image, 4 document, 5 app, 6 other, 7 bt',
    );
  }
}

export const categoryCommand = new Command('category')
  .description('list files by category')
  .argument('<category>', 'category: 1 video, 2 audio, 3 image, 4 document, 5 app, 6 other, 7 bt')
  .option('-d, --dir <path>', 'parent directory', '/')
  .option('--ext <extensions>', 'comma-separated extensions, e.g. jpg,png')
  .option('--no-recursive', 'list current directory only')
  .option('--show-dir', 'include directories')
  .option('--start <number>', 'pagination start', Number, 0)
  .option('-l, --limit <number>', 'max results', Number)
  .option('--order <field>', 'sort field: name, time, size')
  .option('--desc', 'sort descending')
  .option('-t --token <token>', 'access token')
  .action(async (category, options, command) => {
    const { pcs } = command;
    validateCategory(category);
    const order = options.order;
    if (order !== undefined && order !== 'name' && order !== 'time' && order !== 'size') {
      throw new Error(`Invalid order: ${order}. Expected one of: name, time, size`);
    }

    const result = await pcs.categoryList(category, {
      parentPath: options.dir,
      ext: options.ext,
      recursion: options.recursive,
      showDir: options.showDir,
      start: options.start,
      limit: options.limit,
      order,
      desc: options.desc,
    });
    if (isJsonMode(command)) {
      printJson(result);
      return;
    }

    const { list = [], has_more: hasMore } = result;
    if (list.length === 0) {
      console.log(chalk.yellow('No matching files'));
      return;
    }

    console.log(renderFileList(list, (item) => relativeLabel(pcs, item)));
    if (hasMore === 1) {
      console.log(chalk.yellow('More results available; use --start/--limit to paginate.'));
    }
  });
