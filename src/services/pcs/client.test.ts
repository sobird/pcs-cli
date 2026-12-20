import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import axios, { type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';

import { PCSClient } from './client';

class TestPCSClient extends PCSClient {
  public setAdapter(adapter: AxiosAdapter): void {
    this.axios.defaults.adapter = adapter;
  }
}

function mockAdapter(
  client: TestPCSClient,
  handler: (config: InternalAxiosRequestConfig) => unknown,
): InternalAxiosRequestConfig[] {
  const requests: InternalAxiosRequestConfig[] = [];
  client.setAdapter(async (config) => {
    requests.push(config);
    return {
      data: handler(config),
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    };
  });
  return requests;
}

function parseBody(data: unknown): URLSearchParams {
  if (data instanceof URLSearchParams) {
    return data;
  }
  if (typeof data === 'string') {
    return new URLSearchParams(data);
  }
  if (Buffer.isBuffer(data)) {
    return new URLSearchParams(data.toString('utf8'));
  }
  return new URLSearchParams();
}

function listItem(path: string) {
  return {
    server_filename: path.split('/').pop() ?? path,
    server_ctime: 1,
    server_mtime: 1,
    size: 1,
    isdir: 0 as const,
    path,
  };
}

function metaHandler(stream: () => Readable, md5?: string) {
  return (config: InternalAxiosRequestConfig): unknown => {
    if (config.url === '/xpan/file') {
      return { errno: 0, list: [{ fs_id: 123, path: '/apps/myapp/a.bin', isdir: 0 }] };
    }
    if (config.url === '/xpan/multimedia') {
      return {
        errno: 0,
        list: [
          {
            fs_id: 123,
            dlink: 'https://d.pcs.baidu.com/file/abc?sign=1',
            size: 5,
            ...(md5 === undefined ? {} : { md5 }),
          },
        ],
      };
    }
    return stream();
  };
}

describe('PCSClient endpoints', () => {
  afterEach(() => {
    mock.restore();
  });

  it('resolve accepts both relative and already-resolved paths', () => {
    const client = new TestPCSClient('myapp', 'token');

    expect(client.resolve('/file.txt')).toBe('/apps/myapp/file.txt');
    expect(client.resolve('/apps/myapp/file.txt')).toBe('/apps/myapp/file.txt');
    expect(client.resolve('/')).toBe('/apps/myapp');
  });

  it('resolve rejects paths that escape the app root', () => {
    const client = new TestPCSClient('myapp', 'token');

    expect(() => client.resolve('/../other/file.txt')).toThrow('outside the app root');
    expect(() => client.resolve('/apps/myapp/../../other')).toThrow('outside the app root');
    expect(client.resolve('/docs/../a.txt')).toBe('/apps/myapp/a.txt');
  });

  it('delete uses the configured axios instance (baseURL)', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0 }));
    const bareGet = spyOn(axios, 'get').mockRejectedValue(new Error('bare axios must not be used'));

    await client['delete']('/file.txt');

    expect(bareGet).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('post');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/file');
    expect(requests[0].params).toMatchObject({
      method: 'filemanager',
      opera: 'delete',
      access_token: 'token',
    });
    const body = parseBody(requests[0].data);
    expect(JSON.parse(body.get('filelist') ?? '[]')).toEqual(['/apps/myapp/file.txt']);
  });

  it('deleteMany sends a string array filelist', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0 }));

    await client.deleteMany(['/a.txt', '/b.txt']);

    expect(requests[0].params).toMatchObject({ method: 'filemanager', opera: 'delete' });
    const body = parseBody(requests[0].data);
    expect(JSON.parse(body.get('filelist') ?? '[]')).toEqual(['/apps/myapp/a.txt', '/apps/myapp/b.txt']);
  });

  it('list calls xpan/file list with pagination options and clamps limit', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, list: [] }));

    await client.list('/docs', {
      start: 10,
      limit: 2000,
      order: 'size',
      desc: true,
      folder: true,
    });

    expect(requests[0].method).toBe('get');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/file');
    expect(requests[0].params).toMatchObject({
      method: 'list',
      access_token: 'token',
      dir: '/apps/myapp/docs',
      start: 10,
      limit: 1000,
      order: 'size',
      desc: 1,
      folder: 1,
    });
  });
});

describe('PCSClient xpan file APIs', () => {
  it('search calls xpan/file search with resolved dir and options', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, list: [] }));

    await client.search('report', {
      dir: '/docs',
      category: 4,
      recursion: true,
    });

    expect(requests[0].method).toBe('get');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/file');
    expect(requests[0].params).toMatchObject({
      method: 'search',
      access_token: 'token',
      key: 'report',
      dir: '/apps/myapp/docs',
      category: 4,
      recursion: 1,
      num: 500,
    });
  });

  it('search defaults to recursive with fixed num 500', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, list: [] }));

    await client.search('report');

    expect(requests[0].params).toMatchObject({
      method: 'search',
      access_token: 'token',
      key: 'report',
      recursion: 1,
      num: 500,
    });
    expect(requests[0].params).not.toHaveProperty('dir');
  });

  it('search rejects empty or too long keywords', async () => {
    const client = new TestPCSClient('myapp', 'token');

    await expect(client.search('')).rejects.toThrow('key');
    await expect(client.search('a'.repeat(31))).rejects.toThrow('30');
  });

  it('search throws when API returns non-zero errno', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, () => ({ errno: 2, errmsg: 'invalid param' }));

    await expect(client.search('report')).rejects.toThrow('errno 2');
  });

  it('mkdir posts create with isdir=1 to xpan/file', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, path: '/apps/myapp/newdir' }));

    await client.mkdir('/newdir', { rtype: 1 });

    expect(requests[0].method).toBe('post');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/file');
    expect(requests[0].params).toMatchObject({
      method: 'create',
      access_token: 'token',
    });
    const body = parseBody(requests[0].data);
    expect(body.get('path')).toBe('/apps/myapp/newdir');
    expect(body.get('isdir')).toBe('1');
    expect(body.get('rtype')).toBe('1');
  });

  it('move posts filemanager move with filelist JSON', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, info: [] }));

    await client.move('/a.txt', '/dest', { newname: 'b.txt', ondup: 'overwrite' });

    expect(requests[0].method).toBe('post');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/file');
    expect(requests[0].params).toMatchObject({
      method: 'filemanager',
      opera: 'move',
      access_token: 'token',
    });
    const body = parseBody(requests[0].data);
    expect(body.get('async')).toBe('1');
    expect(body.get('ondup')).toBe('overwrite');
    expect(JSON.parse(body.get('filelist') ?? '[]')).toEqual([
      {
        path: '/apps/myapp/a.txt',
        dest: '/apps/myapp/dest',
        newname: 'b.txt',
      },
    ]);
  });

  it('copy posts filemanager copy with default options omitted', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, info: [] }));

    await client.copy('/a.txt', '/dest');

    expect(requests[0].params).toMatchObject({ method: 'filemanager', opera: 'copy' });
    const body = parseBody(requests[0].data);
    expect(body.get('ondup')).toBeNull();
    expect(JSON.parse(body.get('filelist') ?? '[]')).toEqual([
      {
        path: '/apps/myapp/a.txt',
        dest: '/apps/myapp/dest',
      },
    ]);
  });

  it('rename posts filemanager rename with newname', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, info: [] }));

    await client.rename('/a.txt', 'b.txt');

    expect(requests[0].params).toMatchObject({ method: 'filemanager', opera: 'rename' });
    const body = parseBody(requests[0].data);
    expect(JSON.parse(body.get('filelist') ?? '[]')).toEqual([
      {
        path: '/apps/myapp/a.txt',
        newname: 'b.txt',
      },
    ]);
  });

  it('userInfo calls xpan/nas uinfo', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({
      errno: 0,
      baidu_name: 'sobird',
      netdisk_name: 'sobird',
      uk: 123,
      vip_type: 2,
    }));

    const info = await client.userInfo();

    expect(requests[0].method).toBe('get');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/nas');
    expect(requests[0].params).toMatchObject({
      method: 'uinfo',
      vip_version: 2,
      access_token: 'token',
    });
    expect(info.baidu_name).toBe('sobird');
  });

  it('filemanager operations throw when API returns non-zero errno', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, () => ({ errno: 7, errmsg: 'file not found' }));

    await expect(client.rename('/missing.txt', 'x.txt')).rejects.toThrow('errno 7');
  });

  it('filemanager throws when a filelist item fails even if top-level errno is 0', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, () => ({
      errno: 0,
      info: [{ errno: -9, path: '/apps/myapp/a.txt' }],
    }));

    await expect(client.rename('/a.txt', 'b.txt')).rejects.toThrow('errno -9');
  });

  it('precreate posts to xpan/file precreate', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({
      errno: 0,
      uploadid: 'up-1',
      block_list: [1],
      return_type: 1,
    }));

    const result = await client.precreate('/big.bin', 10, ['md5a', 'md5b'], { rtype: 3 });

    expect(requests[0].method).toBe('post');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/file');
    expect(requests[0].params).toMatchObject({
      method: 'precreate',
      access_token: 'token',
    });
    const body = parseBody(requests[0].data);
    expect(body.get('path')).toBe('/apps/myapp/big.bin');
    expect(body.get('size')).toBe('10');
    expect(body.get('isdir')).toBe('0');
    expect(body.get('autoinit')).toBe('1');
    expect(JSON.parse(body.get('block_list') ?? '[]')).toEqual(['md5a', 'md5b']);
    expect(body.get('rtype')).toBe('3');
    expect(result.uploadid).toBe('up-1');
  });

  it('createFile posts to xpan/file create', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({
      errno: 0,
      fs_id: 1,
      path: '/apps/myapp/big.bin',
      size: 10,
    }));

    await client.createFile('/big.bin', 10, 'up-1', ['md5a', 'cloud-md5b'], { rtype: 3 });

    expect(requests[0].method).toBe('post');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/file');
    expect(requests[0].params).toMatchObject({
      method: 'create',
      access_token: 'token',
    });
    const body = parseBody(requests[0].data);
    expect(body.get('path')).toBe('/apps/myapp/big.bin');
    expect(body.get('size')).toBe('10');
    expect(body.get('isdir')).toBe('0');
    expect(body.get('uploadid')).toBe('up-1');
    expect(JSON.parse(body.get('block_list') ?? '[]')).toEqual(['md5a', 'cloud-md5b']);
    expect(body.get('rtype')).toBe('3');
  });

  it('categoryList calls xpan/multimedia categorylist', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, list: [] }));

    await client.categoryList(3, {
      parentPath: '/photos',
      recursion: true,
      showDir: true,
      ext: 'jpg,png',
      limit: 50,
      start: 0,
      order: 'time',
      desc: true,
    });

    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/multimedia');
    expect(requests[0].params).toMatchObject({
      method: 'categorylist',
      access_token: 'token',
      category: '3',
      parent_path: '/apps/myapp/photos',
      recursion: 1,
      show_dir: 1,
      ext: 'jpg,png',
      limit: 50,
      start: 0,
      order: 'time',
      desc: 1,
    });
  });

  it('categoryInfo calls /api/categoryinfo', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({
      errno: 0,
      info: { 3: { count: 2, size: 100 } },
    }));

    const result = await client.categoryInfo('3', { parentPath: '/photos', recursion: false });

    expect(requests[0].baseURL).toBe('https://pan.baidu.com');
    expect(requests[0].url).toBe('/api/categoryinfo');
    expect(requests[0].params).toMatchObject({
      access_token: 'token',
      category: '3',
      parent_path: '/apps/myapp/photos',
      recursion: 0,
    });
    expect(result.info['3']).toEqual({ count: 2, size: 100 });
  });

  it('preserves large request_id as string in parsed responses', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, () => '{"errno":0,"request_id":7791234567890123456,"list":[]}');

    const result = await client.list('/');

    expect(result.request_id).toBe('7791234567890123456');
  });

  it('retries retryable errno 31034 on search', async () => {
    const client = new TestPCSClient('myapp', 'token', { attempts: 3, baseDelayMs: 0 });
    let calls = 0;
    mockAdapter(client, () => {
      calls += 1;
      return calls < 3 ? { errno: 31034, errmsg: 'rate limited' } : { errno: 0, list: [] };
    });

    await client.search('report');

    expect(calls).toBe(3);
  });

  it('does not retry non-idempotent POST mutations', async () => {
    const client = new TestPCSClient('myapp', 'token', { attempts: 3, baseDelayMs: 0 });
    let calls = 0;
    mockAdapter(client, () => {
      calls += 1;
      return { errno: 31034, errmsg: 'rate limited' };
    });

    await expect(client.mkdir('/docs')).rejects.toThrow('errno 31034');
    expect(calls).toBe(1);
  });

  it('still retries read-only POST uniSearch', async () => {
    const client = new TestPCSClient('myapp', 'token', { attempts: 3, baseDelayMs: 0 });
    let calls = 0;
    mockAdapter(client, () => {
      calls += 1;
      return calls < 2 ? { errno: 31034, errmsg: 'rate limited' } : { errno: 0, list: [] };
    });

    await client.uniSearch('find');

    expect(calls).toBe(2);
  });

  it('listDirAll error mentions the maxPages option when pages are exhausted', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, () => ({
      errno: 0,
      list: [{ server_filename: 'a', server_ctime: 1, server_mtime: 1, size: 1, isdir: 0, path: '/apps/myapp/a' }],
    }));

    await expect(client.listDirAll('/', { limit: 1, maxPages: 2 })).rejects.toThrow('maxPages');
  });

  it('listAll calls xpan/multimedia listall', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, list: [], has_more: 0 }));

    await client.listAll('/docs', {
      order: 'name',
      desc: true,
      limit: 5000,
    });

    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/multimedia');
    expect(requests[0].params).toMatchObject({
      method: 'listall',
      access_token: 'token',
      path: '/apps/myapp/docs',
      recursion: 1,
      start: 0,
      limit: 5000,
      order: 'name',
      desc: 1,
    });
  });

  it('listTree pages with cursor until has_more is not 1', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, (config) => {
      if (config.params?.start === 0) {
        return {
          errno: 0,
          list: [{ fs_id: 1, path: '/apps/myapp/a', isdir: 0, size: 1, server_mtime: 1 }],
          has_more: 1,
          cursor: 2,
        };
      }
      return {
        errno: 0,
        list: [{ fs_id: 2, path: '/apps/myapp/b', isdir: 0, size: 1, server_mtime: 1 }],
        has_more: 0,
      };
    });

    const files = await client.listTree('/');

    expect(requests).toHaveLength(2);
    expect(requests[1].params).toMatchObject({ method: 'listall', start: 2 });
    expect(files.map((file) => file.fs_id)).toEqual([1, 2]);
  });

  it('mediaList calls imagelist with page/num pagination', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({ errno: 0, info: [] }));

    const files = await client.mediaList('imagelist', {
      parentPath: '/photos',
      page: 2,
      num: 50,
      order: 'time',
      desc: true,
      recursion: false,
    });

    expect(requests[0].baseURL).toBe('https://pan.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/xpan/file');
    expect(requests[0].params).toMatchObject({
      method: 'imagelist',
      access_token: 'token',
      parent_path: '/apps/myapp/photos',
      page: 2,
      num: 50,
      order: 'time',
      desc: 1,
      recursion: 0,
    });
    expect(files).toEqual([]);
  });

  it('uniSearch posts query params with empty JSON body', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({
      errno: 0,
      list: [{ fs_id: 1, path: '/apps/myapp/contract.pdf', isdir: 0, size: 10, server_mtime: 1 }],
    }));

    const result = await client.uniSearch('find contract', {
      categories: [4],
      num: 10,
      searchType: 1,
    });

    expect(requests[0].method).toBe('post');
    expect(requests[0].baseURL).toBe('https://pan.baidu.com');
    expect(requests[0].url).toBe('/xpan/unisearch');
    expect(requests[0].params).toMatchObject({
      query: 'find contract',
      scene: 'mcpserver',
      access_token: 'token',
      dir: '["/apps/myapp"]',
      category: '[4]',
      num: 10,
      search_type: 1,
    });
    expect(requests[0].data).toBe('{}');
    expect(result.list).toHaveLength(1);
  });

  it('exists returns true when fileMeta succeeds', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, () => ({ errno: 0, list: [{ fs_id: 1 }] }));

    await expect(client.exists('/a.txt')).resolves.toBe(true);
  });

  it('exists returns false for HTTP 404 error_code 31066', async () => {
    const client = new TestPCSClient('myapp', 'token');
    client.setAdapter(() =>
      Promise.reject(
        Object.assign(new Error('Request failed'), {
          isAxiosError: true,
          response: { status: 404, data: { error_code: 31066, error_msg: 'file does not exist' } },
        }),
      ),
    );

    await expect(client.exists('/missing.txt')).resolves.toBe(false);
  });

  it('exists returns true for directory error_code 31301', async () => {
    const client = new TestPCSClient('myapp', 'token');
    client.setAdapter(() =>
      Promise.reject(
        Object.assign(new Error('Request failed'), {
          isAxiosError: true,
          response: { status: 400, data: { error_code: 31301, error_msg: 'not stream file' } },
        }),
      ),
    );

    await expect(client.exists('/folder')).resolves.toBe(true);
  });

  it('exists returns false for errno -9 and rethrows other errnos', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, () => ({ errno: -9, errmsg: 'path not exist' }));
    await expect(client.exists('/missing.txt')).resolves.toBe(false);

    const denied = new TestPCSClient('myapp', 'token');
    mockAdapter(denied, () => ({ errno: 20020, errmsg: 'outside app root' }));
    await expect(denied.exists('/other.txt')).rejects.toThrow('errno 20020');
  });

  it('quota calls /api/quota and maps total/used', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({
      errno: 0,
      total: 1000,
      used: 400,
      free: 100,
      expire: false,
    }));

    const result = await client.quota();

    expect(requests[0].baseURL).toBe('https://pan.baidu.com');
    expect(requests[0].url).toBe('/api/quota');
    expect(requests[0].params).toMatchObject({
      access_token: 'token',
      checkfree: 1,
      checkexpire: 1,
    });
    expect(result).toEqual({ quota: 1000, used: 400, free: 100, expire: false });
  });

  it('listDirAll pages through results until a short page', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, (config) => {
      if (config.params?.start === 0) {
        return { errno: 0, list: [listItem('/apps/myapp/a.txt'), listItem('/apps/myapp/b.txt')] };
      }
      return { errno: 0, list: [listItem('/apps/myapp/c.txt')] };
    });

    const result = await client.listDirAll('/docs', { limit: 2, order: 'name' });

    expect(requests).toHaveLength(2);
    expect(requests[0].params).toMatchObject({
      dir: '/apps/myapp/docs',
      start: 0,
      limit: 2,
      order: 'name',
    });
    expect(requests[1].params).toMatchObject({ start: 2, limit: 2 });
    expect(result.list.map((item) => item.path)).toEqual([
      '/apps/myapp/a.txt',
      '/apps/myapp/b.txt',
      '/apps/myapp/c.txt',
    ]);
  });
});

describe('PCSClient.download', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pcs-download-test-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('resolves fsid and dlink, then streams the file with timeout disabled', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(
      client,
      metaHandler(() => Readable.from([Buffer.from('hello')]), '5d41402abc4b2a76b9719d911017c592'),
    );
    const local = join(dir, 'nested', 'out.bin');

    await client.download('/a.bin', local);

    expect(readFileSync(local, 'utf8')).toBe('hello');
    expect(requests[0]).toMatchObject({
      baseURL: 'https://pan.baidu.com/rest/2.0',
      url: '/xpan/file',
      params: { method: 'meta', access_token: 'token', path: '/apps/myapp/a.bin' },
    });
    expect(requests[1]).toMatchObject({
      baseURL: 'https://pan.baidu.com/rest/2.0',
      url: '/xpan/multimedia',
      params: { method: 'filemetas', access_token: 'token', fsids: '[123]', dlink: 1 },
    });
    expect(requests[2].url).toBe('https://d.pcs.baidu.com/file/abc?sign=1&access_token=token');
    expect(requests[2].timeout).toBe(0);
  });

  it('skips the fileMeta request when fsId is provided', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, (config) => {
      if (config.url === '/xpan/multimedia') {
        return {
          errno: 0,
          list: [{ fs_id: 123, dlink: 'https://d.pcs.baidu.com/file/abc?sign=1', size: 5 }],
        };
      }
      return Readable.from([Buffer.from('hello')]);
    });
    const local = join(dir, 'by-fsid.bin');

    await client.download('/a.bin', local, { fsId: 123 });

    expect(readFileSync(local, 'utf8')).toBe('hello');
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({
      url: '/xpan/multimedia',
      params: { method: 'filemetas', fsids: '[123]', dlink: 1 },
    });
    expect(requests[1].url).toBe('https://d.pcs.baidu.com/file/abc?sign=1&access_token=token');
  });

  it('rejects when filemetas item has a non-zero errno', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, (config) => {
      if (config.url === '/xpan/file') {
        return { errno: 0, list: [{ fs_id: 123, path: '/apps/myapp/a.bin', isdir: 0 }] };
      }
      return { errno: 0, list: [{ errno: -9, fs_id: 123 }] };
    });

    await expect(client.download('/a.bin', join(dir, 'out.bin'))).rejects.toThrow('errno -9');
  });

  it('rejects and removes the file when the downloaded md5 does not match', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(
      client,
      metaHandler(() => Readable.from([Buffer.from('hello')]), '00000000000000000000000000000000'),
    );
    const local = join(dir, 'corrupted.bin');

    await expect(client.download('/a.bin', local)).rejects.toThrow('MD5 mismatch');
    expect(existsSync(local)).toBe(false);
  });

  it('preserves an existing local file and leaves no temp file when md5 does not match', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(
      client,
      metaHandler(() => Readable.from([Buffer.from('hello')]), '00000000000000000000000000000000'),
    );
    const local = join(dir, 'existing.bin');
    writeFileSync(local, 'original content');

    await expect(client.download('/a.bin', local)).rejects.toThrow('MD5 mismatch');
    expect(readFileSync(local, 'utf8')).toBe('original content');
    expect(readdirSync(dir)).toEqual(['existing.bin']);
  });

  it('rejects and removes the partial file when the response stream errors', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(
      client,
      metaHandler(
        () =>
          new Readable({
            read() {
              this.push(Buffer.from('abc'));
              this.destroy(new Error('stream broken'));
            },
          }),
      ),
    );
    const local = join(dir, 'broken.bin');

    await expect(client.download('/a.bin', local)).rejects.toThrow('stream broken');
    expect(existsSync(local)).toBe(false);
  });
});
