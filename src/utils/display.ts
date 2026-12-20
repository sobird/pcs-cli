import chalk from 'chalk';

import { formatBytes } from './bytes';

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

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatTimestamp(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000);
  return `${date.getFullYear()}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function renderFileList<T extends DisplayFile>(items: T[], describe: (item: T) => string): string {
  return items
    .map((item) => {
      const date = formatTimestamp(item.server_mtime).padEnd(22, ' ');
      const size = `${formatBytes(item.size).padStart(15, ' ')}  `;
      return `${chalk.gray(date)}${size}${describe(item)}`;
    })
    .join('\n');
}

export function relativeLabel(pcs: { normalize: (path: string) => string }, item: DisplayFile): string {
  const label = decodePath(pcs.normalize(decodePath(item.path)));
  return item.isdir === 1 ? chalk.blueBright(label) : label;
}
