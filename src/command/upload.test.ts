/* eslint-disable @typescript-eslint/require-await */
import {
  existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';

import { uploadLocalFile, type UploadablePCS } from './upload';

import type { PCSUploadResponse } from '../services/pcs';

interface UploadCall {
  localPath: string;
  path: string;
  ondup?: string;
  type?: string;
}

interface SuperCall {
  path: string;
  param: unknown;
}

function createPcs() {
  const uploadCalls: UploadCall[] = [];
  const superCalls: SuperCall[] = [];
  const pcs: UploadablePCS = {
    async upload(localPath, path, ondup, type) {
      uploadCalls.push({
        localPath, path, ondup, type,
      });
      const response: PCSUploadResponse = {
        ctime: 0,
        fs_id: 0,
        md5: `md5-${basename(localPath)}`,
        mtime: 0,
        path,
        size: 0,
        request_id: 0,
      };
      return response;
    },
    async createSuperFile(path, param) {
      superCalls.push({ path, param });
      return {};
    },
  };
  return { pcs, uploadCalls, superCalls };
}

describe('uploadLocalFile', () => {
  let dir: string;
  let tempDir: string;
  let originalCwd: string;

  beforeEach(() => {
    originalCwd = process.cwd();
    dir = mkdtempSync(join(tmpdir(), 'pcs-upload-test-'));
    tempDir = join(dir, 'temp');
    process.chdir(dir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it('large file only uploads chunks and creates the super file once', async () => {
    writeFileSync(join(dir, 'big.bin'), '1234567890');
    const { pcs, uploadCalls, superCalls } = createPcs();

    await uploadLocalFile(pcs, 'big.bin', '/remote', 4, tempDir);

    expect(uploadCalls).toHaveLength(3);
    expect(uploadCalls.map(call => [call.path, call.type, call.ondup])).toEqual([
      ['', 'tmpfile', 'overwrite'],
      ['', 'tmpfile', 'overwrite'],
      ['', 'tmpfile', 'overwrite'],
    ]);
    expect(superCalls).toEqual([{
      path: '/remote/big.bin',
      param: {
        block_list: ['md5-big.bin.1', 'md5-big.bin.2', 'md5-big.bin.3'],
      },
    }]);

    // The full original file must NOT be uploaded again after chunked upload.
    expect(uploadCalls.some(call => call.localPath === 'big.bin')).toBe(false);

    // Temp chunk files are cleaned up.
    expect(existsSync(tempDir) ? readdirSync(tempDir) : []).toEqual([]);
  });

  it('small file uploads directly without chunking', async () => {
    writeFileSync(join(dir, 'small.bin'), 'ab');
    const { pcs, uploadCalls, superCalls } = createPcs();

    await uploadLocalFile(pcs, 'small.bin', '/remote', 4, tempDir);

    expect(superCalls).toHaveLength(0);
    expect(uploadCalls).toHaveLength(1);
    expect(uploadCalls[0]).toMatchObject({
      localPath: 'small.bin',
      path: '/remote/small.bin',
      ondup: 'overwrite',
    });
    expect(uploadCalls[0].type).toBeUndefined();
  });
});
