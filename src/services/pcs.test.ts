/* eslint-disable @typescript-eslint/require-await */
import {
  existsSync, mkdtempSync, readFileSync, rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import axios, {
  type AxiosAdapter, type InternalAxiosRequestConfig,
} from 'axios';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

import { PCSClient } from './pcs';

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

describe('PCSClient endpoints', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('delete uses the configured axios instance (baseURL)', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({}));
    const bareGet = vi.spyOn(axios, 'get').mockRejectedValue(new Error('bare axios must not be used'));

    await client['delete']('/file.txt');

    expect(bareGet).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(requests[0].baseURL).toBe('https://pcs.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/pcs/file');
    expect(requests[0].params).toMatchObject({
      method: 'delete',
      access_token: 'token',
      path: '/apps/myapp/file.txt',
    });
  });

  it('fetch uses the configured axios instance (baseURL)', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({}));
    const bareGet = vi.spyOn(axios, 'get').mockRejectedValue(new Error('bare axios must not be used'));

    // eslint-disable-next-line @typescript-eslint/no-deprecated
    await client.fetch('https://example.com/a.zip', '/save');

    expect(bareGet).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(requests[0].baseURL).toBe('https://pcs.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/pcs/services/cloud_dl');
    expect(requests[0].params).toMatchObject({
      method: 'add_task',
      access_token: 'token',
      save_path: '/apps/myapp/save',
      source_url: 'https://example.com/a.zip',
    });
  });

  it('createSuperFile uses the configured axios instance (baseURL)', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => ({}));
    const bareGet = vi.spyOn(axios, 'get').mockRejectedValue(new Error('bare axios must not be used'));

    await client.createSuperFile('/big.bin', { block_list: ['a'] });

    expect(bareGet).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(requests[0].baseURL).toBe('https://pcs.baidu.com/rest/2.0');
    expect(requests[0].url).toBe('/pcs/file');
    expect(requests[0].params).toMatchObject({
      method: 'createsuperfile',
      access_token: 'token',
      path: '/apps/myapp/big.bin',
      param: JSON.stringify({ block_list: ['a'] }),
    });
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

  it('writes the downloaded stream to the local file with timeout disabled', async () => {
    const client = new TestPCSClient('myapp', 'token');
    const requests = mockAdapter(client, () => Readable.from([Buffer.from('hello')]));
    const local = join(dir, 'nested', 'out.bin');

    await client.download('/a.bin', local);

    expect(readFileSync(local, 'utf8')).toBe('hello');
    expect(requests[0].timeout).toBe(0);
  });

  it('rejects and removes the partial file when the response stream errors', async () => {
    const client = new TestPCSClient('myapp', 'token');
    mockAdapter(client, () => new Readable({
      read() {
        this.push(Buffer.from('abc'));
        this.destroy(new Error('stream broken'));
      },
    }));
    const local = join(dir, 'broken.bin');

    await expect(client.download('/a.bin', local)).rejects.toThrow('stream broken');
    expect(existsSync(local)).toBe(false);
  });
});
