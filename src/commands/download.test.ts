import { describe, expect, it } from 'bun:test';

import { downloadPath, type DownloadablePCS } from './download';

function createTreePcs(tree: Record<string, { path: string; isdir: 0 | 1 }[]>) {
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
  return { pcs, downloads };
}

describe('downloadPath', () => {
  it('downloads files in nested directories recursively', async () => {
    const { pcs, downloads } = createTreePcs({
      '/': [
        { path: '/apps/myapp/sub', isdir: 1 },
        { path: '/apps/myapp/a.txt', isdir: 0 },
      ],
      '/sub': [{ path: '/apps/myapp/sub/b.txt', isdir: 0 }],
    });

    await downloadPath(pcs, '/', '.');

    expect(downloads.toSorted((a, b) => a.path.localeCompare(b.path))).toEqual([
      { path: '/apps/myapp/a.txt', local: 'a.txt' },
      { path: '/apps/myapp/sub/b.txt', local: 'sub/b.txt' },
    ]);
    expect(downloads).toHaveLength(2);
  });

  it('downloads a single remote file directly to the local path', async () => {
    const { pcs, downloads } = createTreePcs({});
    pcs.fileMeta = async () => ({ isdir: 0 });

    await downloadPath(pcs, '/docs/a.txt', 'out.txt');

    expect(downloads).toEqual([{ path: '/docs/a.txt', local: 'out.txt' }]);
  });

  it('paginates directory listings beyond the first page', async () => {
    const items = Array.from({ length: 1001 }, (_, index) => ({
      path: `/apps/myapp/f${String(index)}.txt`,
      isdir: 0 as const,
    }));
    const downloads: { path: string; local: string }[] = [];
    const pcs: DownloadablePCS = {
      async list(_path, options) {
        const start = options?.start ?? 0;
        const limit = options?.limit ?? 1000;
        return { list: items.slice(start, start + limit) };
      },
      async download(path, local) {
        downloads.push({ path, local });
      },
      normalize(path) {
        return path.replace(/^\/apps\/myapp\/?/u, '');
      },
    };

    await downloadPath(pcs, '/', '.');

    expect(downloads).toHaveLength(1001);
    expect(downloads[1000]).toEqual({ path: '/apps/myapp/f1000.txt', local: 'f1000.txt' });
  });

  it('passes listed fs_id and md5 to download', async () => {
    const calls: { path: string; local: string; meta?: { fsId?: number; md5?: string } }[] = [];
    const pcs: DownloadablePCS = {
      async list() {
        return { list: [{ path: '/apps/myapp/a.txt', isdir: 0, fs_id: 42, md5: 'abc' }] };
      },
      async download(path, local, meta) {
        calls.push({ path, local, meta });
      },
      normalize(path) {
        return path.replace(/^\/apps\/myapp\/?/u, '');
      },
    };

    await downloadPath(pcs, '/', '.');

    expect(calls).toEqual([{ path: '/apps/myapp/a.txt', local: 'a.txt', meta: { fsId: 42, md5: 'abc' } }]);
  });

  it('decodes URL-encoded remote paths for local filenames', async () => {
    const { pcs, downloads } = createTreePcs({
      '/': [{ path: '/apps/myapp/sub/%E4%B8%AD%E6%96%87.txt', isdir: 0 }],
    });

    await downloadPath(pcs, '/', '.');

    expect(downloads).toEqual([{ path: '/apps/myapp/sub/%E4%B8%AD%E6%96%87.txt', local: 'sub/中文.txt' }]);
  });
});
