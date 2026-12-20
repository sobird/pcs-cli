import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { PCSPrecreateResponse, PCSSliceUploadResponse, PCSUploadCreateResponse } from '../services/pcs';
import { PCSApiError } from '../utils/retry';
import { uploadLocalFile, type UploadablePCS } from './upload';

interface UploadCall {
  localPath: string;
  path: string;
  ondup?: string;
  type?: string;
}

interface PrecreateCall {
  path: string;
  size: number;
  blockList: string[];
  options?: { rtype?: number };
}

interface SliceUploadCall {
  path: string;
  uploadid: string;
  partseq: number;
  localPath: string;
  start: number;
  endExclusive: number;
}

interface CreateFileCall {
  path: string;
  size: number;
  uploadid: string;
  blockList: string[];
  options?: { rtype?: number };
}

function createPcs(overrides: Partial<PCSPrecreateResponse> = {}) {
  const calls: {
    upload: UploadCall[];
    precreate: PrecreateCall[];
    sliceUpload: SliceUploadCall[];
    createFile: CreateFileCall[];
  } = {
    upload: [],
    precreate: [],
    sliceUpload: [],
    createFile: [],
  };

  const pcs: UploadablePCS = {
    async upload(localPath, path, ondup, type) {
      calls.upload.push({
        localPath,
        path,
        ondup,
        type,
      });
      return { md5: 'single-md5' };
    },
    async precreate(path, size, blockList, options) {
      calls.precreate.push({
        path,
        size,
        blockList,
        options,
      });
      return {
        errno: 0,
        uploadid: 'up-1',
        block_list: [],
        return_type: 1,
        ...overrides,
      };
    },
    async sliceUpload(path, uploadid, partseq, localPath, start, endExclusive) {
      calls.sliceUpload.push({
        path,
        uploadid,
        partseq,
        localPath,
        start,
        endExclusive,
      });
      return { md5: `cloud-${partseq}` } as PCSSliceUploadResponse;
    },
    async createFile(path, size, uploadid, blockList, options) {
      calls.createFile.push({
        path,
        size,
        uploadid,
        blockList,
        options,
      });
      return {
        errno: 0,
        fs_id: 1,
        path,
        size,
      } as PCSUploadCreateResponse;
    },
  };
  return { pcs, calls };
}

describe('uploadLocalFile', () => {
  let dir: string;
  let originalCwd: string;

  beforeEach(() => {
    originalCwd = process.cwd();
    dir = mkdtempSync(join(tmpdir(), 'pcs-upload-test-'));
    process.chdir(dir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it('small file uses single-step upload when it fits in one slice', async () => {
    writeFileSync('small.txt', 'hello');
    const { pcs, calls } = createPcs();

    await uploadLocalFile(pcs, 'small.txt', '/remote', { sliceSize: 10 });

    expect(calls.precreate).toHaveLength(0);
    expect(calls.sliceUpload).toHaveLength(0);
    expect(calls.createFile).toHaveLength(0);
    expect(calls.upload).toEqual([
      {
        localPath: 'small.txt',
        path: '/remote/small.txt',
        ondup: 'overwrite',
        type: undefined,
      },
    ]);
  });

  it('absolute local path uploads with basename under the remote directory', async () => {
    const absolutePath = join(dir, 'archive.tgz');
    writeFileSync(absolutePath, 'hello');
    const { pcs, calls } = createPcs();

    await uploadLocalFile(pcs, absolutePath, '/', { sliceSize: 10 });

    expect(calls.upload).toEqual([
      {
        localPath: absolutePath,
        path: '/archive.tgz',
        ondup: 'overwrite',
        type: undefined,
      },
    ]);
  });

  it('large file uses precreate, uploads only missing slices and creates with cloud md5s', async () => {
    writeFileSync('big.bin', '1234567890');
    const { pcs, calls } = createPcs({ block_list: [1] });

    await uploadLocalFile(pcs, 'big.bin', '/remote', { sliceSize: 4 });

    expect(calls.upload).toHaveLength(0);
    expect(calls.precreate).toEqual([
      {
        path: '/remote/big.bin',
        size: 10,
        blockList: [
          '81dc9bdb52d04dc20036dbd8313ed055',
          '674f3c2c1a8a6f90461e8a66fb5550ba',
          '8613985ec49eb8f757ae6439e879bb2a',
        ],
        options: { rtype: 3 },
      },
    ]);
    expect(calls.sliceUpload).toEqual([
      {
        path: '/remote/big.bin',
        uploadid: 'up-1',
        partseq: 1,
        localPath: 'big.bin',
        start: 4,
        endExclusive: 8,
      },
    ]);
    expect(calls.createFile).toEqual([
      {
        path: '/remote/big.bin',
        size: 10,
        uploadid: 'up-1',
        blockList: ['81dc9bdb52d04dc20036dbd8313ed055', 'cloud-1', '8613985ec49eb8f757ae6439e879bb2a'],
        options: { rtype: 3 },
      },
    ]);
  });

  it('treats an empty precreate block_list as slice 0', async () => {
    writeFileSync('big.bin', '1234567890');
    const { pcs, calls } = createPcs({ block_list: [] });

    await uploadLocalFile(pcs, 'big.bin', '/remote', { sliceSize: 4 });

    expect(calls.sliceUpload.map((call) => call.partseq)).toEqual([0]);
  });

  it('stops after precreate when rapid upload succeeds', async () => {
    writeFileSync('big.bin', '1234567890');
    const { pcs, calls } = createPcs({ return_type: 2, uploadid: '' });

    await uploadLocalFile(pcs, 'big.bin', '/remote', { sliceSize: 4 });

    expect(calls.precreate).toHaveLength(1);
    expect(calls.sliceUpload).toHaveLength(0);
    expect(calls.createFile).toHaveLength(0);
    expect(calls.upload).toHaveLength(0);
  });

  it('maps ondup newcopy to rtype 1 and forces slices when requested', async () => {
    writeFileSync('small.txt', 'hello');
    const { pcs, calls } = createPcs({ block_list: [0] });

    await uploadLocalFile(pcs, 'small.txt', '/remote', {
      sliceSize: 100,
      forceSlice: true,
      ondup: 'newcopy',
    });

    expect(calls.precreate[0].options).toEqual({ rtype: 1 });
    expect(calls.sliceUpload).toHaveLength(1);
    expect(calls.createFile[0].options).toEqual({ rtype: 1 });
  });

  it('returns the md5 reported by single-step upload', async () => {
    writeFileSync('small.txt', 'hello');
    const { pcs } = createPcs();

    await expect(uploadLocalFile(pcs, 'small.txt', '/remote', { sliceSize: 100 })).resolves.toEqual({
      md5: 'single-md5',
    });
  });

  it('uses precomputed slice md5s for slice upload without rehashing the file', async () => {
    writeFileSync('big.bin', '1234567890');
    const { pcs, calls } = createPcs({ block_list: [1] });
    const precomputed = [
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      'cccccccccccccccccccccccccccccccc',
    ];

    await uploadLocalFile(pcs, 'big.bin', '/remote', { sliceSize: 4, sliceMd5s: precomputed });

    expect(calls.precreate[0].blockList).toEqual(precomputed);
    expect(calls.createFile[0].blockList).toEqual([precomputed[0], 'cloud-1', precomputed[2]]);
  });

  it('returns the md5 computed while hashing slices for large files', async () => {
    writeFileSync('big.bin', '1234567890');
    const { pcs } = createPcs({ block_list: [0, 1, 2] });

    await expect(uploadLocalFile(pcs, 'big.bin', '/remote', { sliceSize: 4 })).resolves.toEqual({
      md5: 'e807f1fcf82d132f9bb018ca6738a19f',
    });
  });

  it('prefers the md5 reported by createFile over the locally computed md5', async () => {
    writeFileSync('big.bin', '1234567890');
    const { pcs } = createPcs({ block_list: [0, 1, 2] });
    const createFile = pcs.createFile;
    pcs.createFile = async (...args) => {
      const result = await createFile(...args);
      return { ...result, md5: 'server-create-md5' };
    };

    await expect(uploadLocalFile(pcs, 'big.bin', '/remote', { sliceSize: 4 })).resolves.toEqual({
      md5: 'server-create-md5',
    });
  });

  it('retries retryable slice failures and supports slice concurrency', async () => {
    writeFileSync('big.bin', '1234567890');
    const sliceCalls: number[] = [];
    const createBlockLists: string[][] = [];
    let failedOnce = false;
    const pcs: UploadablePCS = {
      async upload() {
        throw new Error('unexpected single upload');
      },
      async precreate() {
        return { errno: 0, uploadid: 'up-1', block_list: [0, 1, 2], return_type: 1 };
      },
      async sliceUpload(_path, _uploadid, partseq) {
        if (!failedOnce) {
          failedOnce = true;
          throw new PCSApiError(31034, 'rate limited');
        }
        sliceCalls.push(partseq);
        return { md5: `cloud-${partseq}` };
      },
      async createFile(_path, _size, _uploadid, blockList) {
        createBlockLists.push(blockList);
        return { errno: 0, fs_id: 1, path: '/remote/big.bin', size: 10 };
      },
    };

    await uploadLocalFile(pcs, 'big.bin', '/remote', {
      sliceSize: 4,
      sliceConcurrency: 2,
      retry: { attempts: 2, baseDelayMs: 0 },
    });

    expect(sliceCalls).toHaveLength(3);
    expect(createBlockLists).toEqual([['cloud-0', 'cloud-1', 'cloud-2']]);
  });
});
