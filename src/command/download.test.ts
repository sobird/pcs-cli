/* eslint-disable @typescript-eslint/require-await */
import { describe, expect, it } from 'bun:test';

import { downloadPath, type DownloadablePCS } from './download';

describe('downloadPath', () => {
  it('downloads files in nested directories recursively', async () => {
    const tree: Record<string, { path: string; isdir: 0 | 1 }[]> = {
      '/': [
        { path: '/apps/myapp/sub', isdir: 1 },
        { path: '/apps/myapp/a.txt', isdir: 0 },
      ],
      '/sub': [
        { path: '/apps/myapp/sub/b.txt', isdir: 0 },
      ],
    };
    const downloads: { path: string; local: string }[] = [];
    const pcs: DownloadablePCS = {
      async list(path) {
        const key = path.startsWith('/') ? path : `/${path}`;
        return { list: tree[key] ?? [] };
      },
      async download(path, local) {
        downloads.push({ path, local });
      },
      normalize(path) {
        return path.replace(/^\/apps\/myapp\/?/u, '');
      },
    };

    await downloadPath(pcs, '/', '.');

    expect(downloads.sort((a, b) => a.path.localeCompare(b.path))).toEqual([
      { path: '/apps/myapp/a.txt', local: 'a.txt' },
      { path: '/apps/myapp/sub/b.txt', local: 'sub/b.txt' },
    ]);
    expect(downloads).toHaveLength(2);
  });
});
