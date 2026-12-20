import chalk from 'chalk';
import { Command } from 'commander';

import { relativeLabel, renderFileList } from '../utils/display';
import { validateIntegerOption } from '../utils/options';
import { isJsonMode, printJson } from '../utils/output';

function parseCategories(value: string | undefined): number[] | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  const categories = value.split(',').map((part) => Number(part.trim()));
  if (categories.some((category) => !Number.isInteger(category) || category < 1 || category > 7)) {
    throw new Error('categories must be 1-7 (comma separated)');
  }
  return categories;
}

export const semanticCommand = new Command('semantic')
  .description('semantic search remote files')
  .argument('<query>', 'natural language query')
  .option('-d, --dirs <paths>', 'comma-separated search directories', '/')
  .option('-c, --categories <numbers>', 'comma-separated categories (1-7)')
  .option('-n, --num <number>', 'max results (1-500)', Number)
  .option('--search-type <number>', '0 simple, 1 semantic, 2 auto', Number, 2)
  .option('-t --token <token>', 'access token')
  .action(async (query, options, command) => {
    const { pcs } = command;
    const searchType = options.searchType;
    if (searchType !== 0 && searchType !== 1 && searchType !== 2) {
      throw new Error('search-type must be 0, 1 or 2');
    }
    validateIntegerOption('num', options.num, { min: 1, max: 500 });
    const dirs = options.dirs
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '');
    const categories = parseCategories(options.categories);

    const result = await pcs.uniSearch(query, {
      dirs,
      categories,
      num: options.num,
      searchType,
    });
    if (isJsonMode(command)) {
      printJson(result);
      return;
    }

    const { list = [] } = result;
    if (list.length === 0) {
      console.log(
        chalk.yellow('No matching files (empty result may also mean the app lacks semantic search permission)'),
      );
      return;
    }

    console.log(renderFileList(list, (item) => relativeLabel(pcs, item)));
  });
