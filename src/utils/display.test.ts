import { describe, expect, it } from 'bun:test';

import { decodePath, formatTimestamp, renderFileList } from './display';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

describe('display', () => {
  it('decodes URL-encoded paths and falls back on invalid input', () => {
    expect(decodePath('%E6%96%87%E4%BB%B6.txt')).toBe('文件.txt');
    expect(decodePath('%E0%A4%A')).toBe('%E0%A4%A');
  });

  it('formats unix timestamps in local time', () => {
    const seconds = 1700000000;
    const date = new Date(seconds * 1000);
    const expected = `${date.getFullYear()}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;

    expect(formatTimestamp(seconds)).toBe(expected);
  });

  it('renders aligned date, size and label columns', () => {
    const output = renderFileList(
      [
        {
          path: '/a.txt',
          size: 12,
          server_mtime: 0,
          isdir: 0,
        },
        {
          path: '/big.bin',
          size: 1024 * 1024,
          server_mtime: 0,
          isdir: 0,
        },
      ],
      (item) => item.path,
    );
    const lines = output.split('\n');

    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2} {15}12B {2}\/a\.txt$/u);
    expect(lines[1]).toMatch(/\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2} {15}1MB {2}\/big\.bin$/u);
  });
});
