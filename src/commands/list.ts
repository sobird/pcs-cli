import { basename } from 'node:path/posix';

import { Command } from 'commander';

import { decodePath, relativeLabel, renderFileList } from '../utils/display';
import { parseOrder, validateIntegerOption } from '../utils/options';
import { isJsonMode, printJson } from '../utils/output';

export const listCommand = new Command('list')
  .description('list directory contents')
  .argument('[path]', 'path', '/')
  .alias('ll')
  .option('-t --token <token>', 'access token')
  .option('--tree', 'recursively list subdirectories')
  .option('--all', 'fetch all pages automatically')
  .option('--start <number>', 'pagination start', Number, 0)
  .option('-l, --limit <number>', 'max results (1-1000)', Number)
  .option('--max-pages <number>', 'max pages when auto-paginating (--all/--tree)', Number, 50)
  .option('--order <field>', 'sort field: name, time, size')
  .option('--desc', 'sort descending')
  .option('--folder', 'only list folders')
  .action(async (path, options, command) => {
    const { pcs } = command;
    const order = parseOrder(options.order);

    if (options.tree && options.all) {
      throw new Error('--tree and --all cannot be used together');
    }
    if (options.all && options.start !== 0) {
      throw new Error('--start cannot be used with --all');
    }
    if (options.tree && options.start !== 0) {
      throw new Error('--start cannot be used with --tree');
    }
    validateIntegerOption('start', options.start, { min: 0 });
    validateIntegerOption('limit', options.limit, { min: 1, max: 1000 });
    const maxPages = validateIntegerOption('max-pages', options.maxPages, { min: 1 });

    if (options.tree) {
      const files = await pcs.listTree(path, {
        order,
        desc: options.desc,
        limit: options.limit,
        maxPages,
      });
      if (isJsonMode(command)) {
        printJson(files);
        return;
      }
      if (files.length === 0) {
        console.log('Empty directory');
        return;
      }
      console.log(renderFileList(files, (item) => relativeLabel(pcs, item)));
      return;
    }

    const { list } =
      options.all === true
        ? await pcs.listDirAll(path, {
            limit: options.limit,
            maxPages,
            order,
            desc: options.desc,
            folder: options.folder,
          })
        : await pcs.list(path, {
            start: options.start,
            limit: options.limit,
            order,
            desc: options.desc,
            folder: options.folder,
          });
    if (isJsonMode(command)) {
      printJson(list);
      return;
    }

    console.log(
      renderFileList(list, (item) => {
        const decodedPath = decodePath(item.path);
        const rawName =
          item.server_filename !== undefined && item.server_filename !== ''
            ? item.server_filename
            : basename(decodedPath);
        return decodePath(rawName);
      }),
    );
  });
