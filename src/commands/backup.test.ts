import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readManifest } from '../utils/backup';
import { runBackup } from './backup';
import type { UploadablePCS } from './upload';

interface UploadCall {
  localPath: string;
  path: string;
  ondup?: string;
}

function createFakePcs(
  options: {
    failPaths?: Set<string>;
    remoteFiles?: Array<{ path: string; isdir: 0 | 1 }>;
    remoteExists?: boolean;
    uploadResponseMd5?: string;
  } = {},
) {
  const uploadCalls: UploadCall[] = [];
  const deletedPaths: string[] = [];
  const pcs: UploadablePCS & {
    name: string;
    exists: (path: string) => Promise<boolean>;
    resolve: (path: string) => string;
    listTree: (path: string) => Promise<Array<{ path: string; isdir: 0 | 1 }>>;
    deleteMany: (paths: string[]) => Promise<unknown>;
  } = {
    name: 'testapp',
    async exists() {
      return options.remoteExists ?? true;
    },
    resolve(path) {
      if (path.startsWith('/apps/testapp')) {
        return path;
      }
      return `/apps/testapp${path.startsWith('/') ? '' : '/'}${path}`;
    },
    async listTree() {
      return options.remoteFiles ?? [];
    },
    async deleteMany(paths) {
      deletedPaths.push(...paths);
      return { errno: 0 };
    },
    async upload(localPath, path, ondup) {
      if (options.failPaths?.has(path) === true) {
        throw new Error(`upload failed: ${path}`);
      }
      uploadCalls.push({ localPath, path, ondup });
      const md5 = createHash('md5').update(readFileSync(localPath)).digest('hex');
      return { md5: options.uploadResponseMd5 ?? md5 };
    },
    async precreate() {
      throw new Error('unexpected precreate');
    },
    async sliceUpload() {
      throw new Error('unexpected sliceUpload');
    },
    async createFile() {
      throw new Error('unexpected createFile');
    },
  };
  return { pcs, uploadCalls, deletedPaths };
}

const fastRetry = { attempts: 1, baseDelayMs: 0 };

describe('runBackup', () => {
  let dir: string;
  let localDir: string;
  let manifestPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pcs-backup-test-'));
    localDir = join(dir, 'local');
    manifestPath = join(dir, 'manifests', 'backup.json');
    mkdirSync(join(localDir, 'sub'), { recursive: true });
    mkdirSync(join(localDir, '.git'), { recursive: true });
    writeFileSync(join(localDir, 'a.txt'), 'aaa');
    writeFileSync(join(localDir, 'sub/b.txt'), 'bbb');
    writeFileSync(join(localDir, '.git/config'), 'git');
    writeFileSync(join(localDir, 'debug.log'), 'log');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('uploads files and writes manifest, then skips unchanged files', async () => {
    const { pcs, uploadCalls } = createFakePcs();

    const first = await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
    });

    expect(first).toMatchObject({
      remoteRoot: '/backup',
      total: 2,
      uploaded: 2,
      skipped: 0,
      failed: 0,
      bytesUploaded: 6,
    });
    expect(uploadCalls).toEqual([
      { localPath: join(localDir, 'a.txt'), path: '/backup/a.txt', ondup: 'overwrite' },
      { localPath: join(localDir, 'sub/b.txt'), path: '/backup/sub/b.txt', ondup: 'overwrite' },
    ]);
    const manifest = readManifest(manifestPath, localDir, '/backup');
    expect(manifest.entries['a.txt']?.md5).toBe('47bce5c74f589f4867dbd57e9ca9f808');
    expect(manifest.entries['sub/b.txt']?.md5).toBe('08f8e0260c64418510cefb2b06eee5cd');

    const second = await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
    });
    expect(second).toMatchObject({ total: 2, uploaded: 0, skipped: 2, failed: 0 });
    expect(uploadCalls).toHaveLength(2);
  });

  it('records the md5 reported by the upload response for new files', async () => {
    const { pcs } = createFakePcs({ uploadResponseMd5: 'server-md5' });

    await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
    });

    expect(readManifest(manifestPath, localDir, '/backup').entries['a.txt']?.md5).toBe('server-md5');
  });

  it('skips upload when mtime changes but content md5 is unchanged', async () => {
    const { pcs, uploadCalls } = createFakePcs();
    await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
    });

    const future = new Date(Date.now() + 5000);
    utimesSync(join(localDir, 'a.txt'), future, future);
    const summary = await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
    });

    expect(summary).toMatchObject({ uploaded: 0, skipped: 2 });
    expect(uploadCalls).toHaveLength(2);
  });

  it('uploads changed content and records update in manifest', async () => {
    const { pcs, uploadCalls } = createFakePcs();
    await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
    });

    writeFileSync(join(localDir, 'a.txt'), 'aaaa');
    const summary = await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
      concurrency: 2,
    });

    expect(summary).toMatchObject({ uploaded: 1, skipped: 1, failed: 0 });
    expect(uploadCalls).toHaveLength(3);
    expect(uploadCalls[2]).toMatchObject({ path: '/backup/a.txt' });
    expect(readManifest(manifestPath, localDir, '/backup').entries['a.txt']?.md5).toBe(
      '74b87337454200d4d33f80c4663dc5e5',
    );
  });

  it('reports failures without aborting and resumes them on next run', async () => {
    const failing = createFakePcs({ failPaths: new Set(['/backup/a.txt']) });
    const first = await runBackup(failing.pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
    });

    expect(first).toMatchObject({ total: 2, uploaded: 1, failed: 1 });
    expect(first.files.find((file) => file.path === 'a.txt')).toMatchObject({
      status: 'failed',
      error: 'upload failed: /backup/a.txt',
    });
    expect(readManifest(manifestPath, localDir, '/backup').entries['a.txt']).toBeUndefined();
    expect(readManifest(manifestPath, localDir, '/backup').entries['sub/b.txt']).toBeDefined();

    const healthy = createFakePcs();
    const second = await runBackup(healthy.pcs, localDir, 'backup', {
      excludes: ['*.log'],
      manifestPath,
      retry: fastRetry,
    });
    expect(second).toMatchObject({ uploaded: 1, skipped: 1, failed: 0 });
    expect(healthy.uploadCalls.map((call) => call.path)).toEqual(['/backup/a.txt']);
  });

  it('dry-run reports files without uploading or writing manifest', async () => {
    const { pcs, uploadCalls } = createFakePcs();

    const summary = await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      dryRun: true,
      manifestPath,
      concurrency: 2,
    });

    expect(summary).toMatchObject({ dryRun: true, uploaded: 0, skipped: 0, failed: 0 });
    expect(summary.files.map((file) => file.status)).toEqual(['planned', 'planned']);
    expect(uploadCalls).toHaveLength(0);
    expect(existsSync(manifestPath)).toBe(false);
  });

  it('keeps slices of a single file sequential while uploading files concurrently', async () => {
    const source = join(dir, 'big-local');
    mkdirSync(source);
    writeFileSync(join(source, 'f1.bin'), '01234567');
    writeFileSync(join(source, 'f2.bin'), '89abcdef');
    const perPathActive: Record<string, number> = {};
    const perPathMax: Record<string, number> = {};
    let totalActive = 0;
    let totalMax = 0;
    const pcs: UploadablePCS = {
      async upload() {
        throw new Error('unexpected single upload');
      },
      async precreate(_path, _size, blockList) {
        return {
          errno: 0,
          uploadid: 'u1',
          block_list: blockList.map((_, index) => index),
          return_type: 1,
        };
      },
      async sliceUpload(path, _uploadid, partseq) {
        perPathActive[path] = (perPathActive[path] ?? 0) + 1;
        perPathMax[path] = Math.max(perPathMax[path] ?? 0, perPathActive[path]);
        totalActive += 1;
        totalMax = Math.max(totalMax, totalActive);
        await new Promise((resolve) => {
          setTimeout(resolve, 10);
        });
        totalActive -= 1;
        perPathActive[path] -= 1;
        return { md5: `m${String(partseq)}` };
      },
      async createFile(path, size) {
        return { errno: 0, fs_id: 1, path, size };
      },
    };

    const summary = await runBackup(pcs, source, '/backup/big', {
      manifestPath,
      sliceSize: 4,
      concurrency: 2,
      retry: fastRetry,
    });

    expect(summary).toMatchObject({ uploaded: 2, failed: 0 });
    expect(Math.max(...Object.values(perPathMax))).toBe(1);
    expect(totalMax).toBeGreaterThan(1);
  });

  it('prune deletes remote files that no longer exist locally', async () => {
    const { pcs, deletedPaths } = createFakePcs({
      remoteFiles: [
        { path: '/apps/testapp/backup/a.txt', isdir: 0 },
        { path: '/apps/testapp/backup/sub', isdir: 1 },
        { path: '/apps/testapp/backup/sub/b.txt', isdir: 0 },
        { path: '/apps/testapp/backup/old.txt', isdir: 0 },
        { path: '/apps/testapp/backup/sub/old2.txt', isdir: 0 },
      ],
    });

    const summary = await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      prune: true,
      manifestPath,
      retry: fastRetry,
    });

    expect(summary.pruned).toBe(2);
    expect(summary.prunedPaths).toEqual(['old.txt', 'sub/old2.txt']);
    expect(deletedPaths).toEqual(['/apps/testapp/backup/old.txt', '/apps/testapp/backup/sub/old2.txt']);
  });

  it('prune also removes remote directories that no longer contain local files', async () => {
    const { pcs, deletedPaths } = createFakePcs({
      remoteFiles: [
        { path: '/apps/testapp/backup/a.txt', isdir: 0 },
        { path: '/apps/testapp/backup/sub', isdir: 1 },
        { path: '/apps/testapp/backup/sub/b.txt', isdir: 0 },
        { path: '/apps/testapp/backup/extra', isdir: 1 },
        { path: '/apps/testapp/backup/extra/old.txt', isdir: 0 },
        { path: '/apps/testapp/backup/extra/deep', isdir: 1 },
      ],
    });

    const summary = await runBackup(pcs, localDir, 'backup', {
      excludes: ['*.log'],
      prune: true,
      manifestPath,
      retry: fastRetry,
    });

    expect(summary.pruned).toBe(1);
    expect(summary.prunedPaths).toEqual(['extra/old.txt']);
    expect(summary.prunedDirs).toEqual(['extra']);
    expect(deletedPaths).toEqual(['/apps/testapp/backup/extra/old.txt', '/apps/testapp/backup/extra']);
  });

  it('prune does nothing when remote directory does not exist or in dry-run', async () => {
    const missing = createFakePcs({
      remoteExists: false,
      remoteFiles: [{ path: '/apps/testapp/backup/old.txt', isdir: 0 }],
    });
    const missingSummary = await runBackup(missing.pcs, localDir, 'backup', {
      excludes: ['*.log'],
      prune: true,
      manifestPath,
      retry: fastRetry,
    });
    expect(missingSummary.pruned).toBe(0);
    expect(missing.deletedPaths).toHaveLength(0);

    const dry = createFakePcs({
      remoteFiles: [{ path: '/apps/testapp/backup/old.txt', isdir: 0 }],
    });
    const drySummary = await runBackup(dry.pcs, localDir, 'backup', {
      excludes: ['*.log'],
      prune: true,
      dryRun: true,
      manifestPath,
    });
    expect(drySummary.pruned).toBe(0);
    expect(dry.deletedPaths).toHaveLength(0);
  });
});

// Ensure manifest file is valid JSON for debugging failures.
it('writes readable manifest json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pcs-backup-json-'));
  const localDir = join(dir, 'local');
  mkdirSync(localDir);
  writeFileSync(join(localDir, 'x.txt'), 'x');
  const manifestPath = join(dir, 'manifest.json');
  const { pcs } = createFakePcs();
  await runBackup(pcs, localDir, '/backup', { manifestPath, retry: fastRetry });
  expect(JSON.parse(readFileSync(manifestPath, 'utf8'))).toHaveProperty('entries');
  rmSync(dir, { recursive: true, force: true });
});
