import bytes from 'bytes';
import chalk from 'chalk';
import cliui from 'cliui';
import dayjs from 'dayjs';

export interface DisplayFile {
  path: string;
  size: number;
  server_mtime: number;
  isdir: 0 | 1;
}

export function decodePath(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function renderFileList<T extends DisplayFile>(items: T[], describe: (item: T) => string): string {
  const ui = cliui({});
  items.forEach((item) => {
    ui.div(
      {
        text: chalk.gray(dayjs.unix(item.server_mtime).format('YYYY/MM/DD HH:mm:ss')),
        width: 22,
        padding: [0, 0, 0, 0],
      },
      {
        text: bytes(item.size) ?? '',
        width: 15,
        align: 'right',
        padding: [0, 2, 0, 0],
      },
      {
        text: describe(item),
        padding: [0, 0, 0, 0],
      },
    );
  });
  return ui.toString();
}

export function relativeLabel(pcs: { normalize: (path: string) => string }, item: DisplayFile): string {
  const label = decodePath(pcs.normalize(decodePath(item.path)));
  return item.isdir === 1 ? chalk.blueBright(label) : label;
}
