import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';

interface Captured {
  hostname?: string;
  path?: string;
  chunks: Buffer[];
}

type ResponseCallback = (res: EventEmitter) => void;

class FakeRequest extends Writable {
  public headers: Record<string, string> = {};

  constructor(private readonly captured: Captured) {
    super();
  }

  public override _write(chunk: Buffer, _encoding: BufferEncoding, callback: (error?: Error | null) => void): void {
    this.captured.chunks.push(chunk);
    callback();
  }

  public setHeader(name: string, value: string): void {
    this.headers[name] = value;
  }
}

const requestMock = mock(
  (_options: { hostname?: string; path?: string }, _callback?: ResponseCallback): FakeRequest => {
    throw new Error('request mock is not configured');
  },
);

await mock.module('node:https', () => ({
  default: { request: requestMock },
}));

// Import after mocking node:https so PCSClient picks up the mocked module.
const { PCSClient: Client } = await import('./client');

function setupRequest() {
  const captured: Captured = { chunks: [] };
  let req: FakeRequest | undefined;
  let onResponse: ResponseCallback | undefined;

  requestMock.mockClear();
  requestMock.mockImplementation((options: { hostname?: string; path?: string }, callback?: ResponseCallback) => {
    captured.hostname = options.hostname;
    captured.path = options.path;
    onResponse = callback;
    req = new FakeRequest(captured);
    return req;
  });

  return {
    captured,
    getReq(): FakeRequest {
      if (req === undefined) {
        throw new Error('request was not created');
      }
      return req;
    },
    respond(res: EventEmitter): void {
      onResponse?.(res);
    },
  };
}

async function flushRequestEnd(req: Writable): Promise<void> {
  if (req.writableFinished) {
    return;
  }
  await new Promise<void>((resolve) => {
    req.once('finish', () => {
      resolve();
    });
  });
}

describe('PCSClient.upload', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pcs-upload-http-test-'));
    file = join(dir, 'local.txt');
    writeFileSync(file, 'hello');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('parses the response even when JSON arrives split across chunks', async () => {
    const fake = setupRequest();
    const client = new Client('myapp', 'token');
    const promise = client.upload(file, '/remote.txt');
    await flushRequestEnd(fake.getReq());

    const res = new EventEmitter();
    fake.respond(res);
    const body = JSON.stringify({ md5: 'abc123', path: '/apps/myapp/remote.txt' });
    res.emit('data', Buffer.from(body.slice(0, 8)));
    res.emit('data', Buffer.from(body.slice(8)));
    res.emit('end');

    await expect(promise).resolves.toMatchObject({ md5: 'abc123' });
  });

  it('rejects when the request emits an error', async () => {
    const fake = setupRequest();
    const client = new Client('myapp', 'token');
    const promise = client.upload(file, '/remote.txt');
    const req = fake.getReq();

    const outcome = promise.then(
      () => 'resolved',
      (error: unknown) => `rejected:${error instanceof Error ? error.message : String(error)}`,
    );
    req.emit('error', new Error('network down'));

    await expect(
      Promise.race([
        outcome,
        new Promise<string>((resolve) => {
          setTimeout(() => {
            resolve('timeout');
          }, 300);
        }),
      ]),
    ).resolves.toBe('rejected:network down');
  });

  it('sliceUpload posts a slice to d.pcs.baidu.com superfile2', async () => {
    writeFileSync(file, 'hello world');
    const fake = setupRequest();
    const client = new Client('myapp', 'token');
    const promise = client.sliceUpload('/big.bin', 'up-1', 2, file, 0, 5);
    await flushRequestEnd(fake.getReq());

    const res = new EventEmitter();
    fake.respond(res);
    res.emit('data', Buffer.from(JSON.stringify({ md5: 'cloud-md5' })));
    res.emit('end');

    await expect(promise).resolves.toMatchObject({ md5: 'cloud-md5' });
    expect(fake.captured.hostname).toBe('d.pcs.baidu.com');
    const url = new URL(`https://example.com${fake.captured.path ?? ''}`);
    expect(url.pathname).toBe('/rest/2.0/pcs/superfile2');
    expect(url.searchParams.get('method')).toBe('upload');
    expect(url.searchParams.get('type')).toBe('tmpfile');
    expect(url.searchParams.get('path')).toBe('/apps/myapp/big.bin');
    expect(url.searchParams.get('uploadid')).toBe('up-1');
    expect(url.searchParams.get('partseq')).toBe('2');
    expect(url.searchParams.get('access_token')).toBe('token');
    const body = Buffer.concat(fake.captured.chunks).toString('utf8');
    expect(body).toContain('hello');
    expect(body).not.toContain('world');
  });

  it('does not allow the remote path to inject multipart headers', async () => {
    const fake = setupRequest();
    const client = new Client('myapp', 'token');
    const promise = client.upload(file, '/a\r\nX-Injected: 1.txt');
    await flushRequestEnd(fake.getReq());

    const body = Buffer.concat(fake.captured.chunks).toString('utf8');
    const res = new EventEmitter();
    fake.respond(res);
    res.emit('data', Buffer.from(JSON.stringify({ md5: 'x' })));
    res.emit('end');
    await promise;

    expect(body).not.toContain('\r\nX-Injected');
  });
});
