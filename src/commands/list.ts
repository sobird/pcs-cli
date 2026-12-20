import { basename } from 'node:path/posix';

import { Command } from 'commander';

import { decodePath, relativeLabel, renderFileList } from '../utils/display';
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
  .option('--order <field>', 'sort field: name, time, size')
  .option('--desc', 'sort descending')
  .option('--folder', 'only list folders')
  .action(async (path, options, command) => {
    const { pcs } = command;
    const order = options.order;
    if (order !== undefined && order !== 'name' && order !== 'time' && order !== 'size') {
      throw new Error(`Invalid order: ${order}. Expected one of: name, time, size`);
    }

    if (options.tree && options.all) {
      throw new Error('--tree and --all cannot be used together');
    }

    if (options.tree) {
      const files = await pcs.listTree(path, {
        order,
        desc: options.desc,
        limit: options.limit,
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
