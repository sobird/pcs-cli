import { existsSync, statSync } from 'node:fs';
import { join, posix, resolve as resolvePath } from 'node:path';

import chalk from 'chalk';
import { Command } from 'commander';

import { UPLOAD_SLICE_SIZE } from '../services/pcs';
import {
  collectLocalFiles,
  createManifestFlusher,
  manifestPathFor,
  normalizeRemoteRoot,
  parseExcludePatterns,
  readManifest,
} from '../utils/backup';
import { PCS_HOME } from '../utils/constants';
import { decodePath } from '../utils/display';
import { computeFileMd5s, md5OfRange } from '../utils/md5';
import { isJsonMode, printJson } from '../utils/output';
import { type RetryOptions } from '../utils/retry';
import { uploadLocalFile, type UploadablePCS } from './upload';

export interface BackupPCS extends UploadablePCS {
  name?: string;
  exists?: (path: string) => Promise<boolean>;
  resolve?: (path: string) => string;
  listTree?: (path: string) => Promise<Array<{ path: string; isdir: 0 | 1 }>>;
  deleteMany?: (paths: string[]) => Promise<unknown>;
}

export interface BackupFileResult {
  path: string;
  status: 'uploaded' | 'skipped' | 'planned' | 'failed';
  size: number;
  error?: string;
}

export interface BackupSummary {
  localRoot: string;
  remoteRoot: string;
  dryRun: boolean;
  total: number;
  uploaded: number;
  skipped: number;
  failed: number;
  pruned: number;
  prunedPaths: string[];
  prunedDirs: string[];
  bytesUploaded: number;
  files: BackupFileResult[];
}

export interface BackupOptions {
  excludes?: string[];
  dryRun?: boolean;
  prune?: boolean;
  concurrency?: number;
  manifestPath?: string;
  sliceSize?: number;
  retry?: RetryOptions;
}

export async function runBackup(
  pcs: BackupPCS,
  local: string,
  remote: string,
  options: BackupOptions = {},
): Promise<BackupSummary> {
  if (!existsSync(local) || !statSync(local).isDirectory()) {
    throw new Error(`Local directory not found: ${local}`);
  }

  const localRoot = resolvePath(local);
  const remoteRoot = normalizeRemoteRoot(remote);
  const dryRun = options.dryRun === true;
  const requestedConcurrency = options.concurrency ?? 1;
  const concurrency = Number.isInteger(requestedConcurrency) && requestedConcurrency > 0 ? requestedConcurrency : 1;

  const files = await collectLocalFiles(localRoot, options.excludes ?? []);
  const manifestPath =
    options.manifestPath ?? manifestPathFor(pcs.name ?? 'pcs', remoteRoot, join(PCS_HOME, 'manifests'));
  const manifest = readManifest(manifestPath, localRoot, remoteRoot);
  manifest.localRoot = localRoot;
  manifest.remoteRoot = remoteRoot;
  const sliceSize = options.sliceSize ?? UPLOAD_SLICE_SIZE;
  const flusher = createManifestFlusher(manifestPath, manifest);
  flusher.schedule();

  const results: BackupFileResult[] = [];
  let nextIndex = 0;
  let bytesUploaded = 0;

  const processFile = async (file: (typeof files)[number]): Promise<BackupFileResult> => {
    const existing = manifest.entries[file.relativePath];
    if (existing !== undefined && existing.size === file.size && existing.mtimeMs === file.mtimeMs) {
      return { path: file.relativePath, status: 'skipped', size: file.size };
    }

    if (dryRun) {
      return { path: file.relativePath, status: 'planned', size: file.size };
    }

    try {
      let md5: string | undefined;
      let sliceMd5s: string[] | undefined;
      if (existing !== undefined && existing.size === file.size) {
        // One pass yields both the whole-file md5 (for the skip check) and slice md5s (for upload).
        const computed = await computeFileMd5s(file.absolutePath, sliceSize, file.size);
        if (existing.md5 === computed.md5) {
          existing.mtimeMs = file.mtimeMs;
          flusher.schedule();
          return { path: file.relativePath, status: 'skipped', size: file.size };
        }
        md5 = computed.md5;
        sliceMd5s = computed.slices;
      }

      const remoteDir = posix.dirname(posix.join(remoteRoot, file.relativePath));
      const uploadResult = await uploadLocalFile(pcs, file.absolutePath, remoteDir, {
        ondup: 'overwrite',
        quiet: true,
        sliceSize: options.sliceSize,
        sliceMd5s,
        retry: options.retry,
      });
      if (md5 === undefined) {
        md5 =
          uploadResult.md5 !== undefined && uploadResult.md5 !== ''
            ? uploadResult.md5
            : await md5OfRange(file.absolutePath, 0, file.size);
      }
      manifest.entries[file.relativePath] = {
        size: file.size,
        mtimeMs: file.mtimeMs,
        md5,
        uploadedAt: new Date().toISOString(),
      };
      flusher.schedule();
      bytesUploaded += file.size;
      return { path: file.relativePath, status: 'uploaded', size: file.size };
    } catch (error) {
      return {
        path: file.relativePath,
        status: 'failed',
        size: file.size,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };

  const worker = async (): Promise<void> => {
    while (nextIndex < files.length) {
      const index = nextIndex;
      nextIndex += 1;
      // oxlint-disable-next-line no-await-in-loop
      results[index] = await processFile(files[index]);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(files.length, 1)) }, () => worker()));

  let prunedPaths: string[] = [];
  let prunedDirs: string[] = [];
  if (options.prune === true && !dryRun) {
    if (
      pcs.exists === undefined ||
      pcs.resolve === undefined ||
      pcs.listTree === undefined ||
      pcs.deleteMany === undefined
    ) {
      throw new Error('prune requires a full PCSClient');
    }

    if (await pcs.exists(remoteRoot)) {
      const decodedRoot = decodePath(pcs.resolve(remoteRoot));
      const localSet = new Set(files.map((file) => file.relativePath));
      const remoteFiles = await pcs.listTree(remoteRoot);
      const decodedItems = remoteFiles
        .map((item) => {
          const decodedPath = decodePath(item.path);
          return {
            path: decodedPath,
            isdir: item.isdir,
            relativePath: posix.relative(decodedRoot, decodedPath),
          };
        })
        .filter((item) => item.relativePath !== '' && !item.relativePath.startsWith('..'));
      const extras = decodedItems.filter((item) => item.isdir === 0 && !localSet.has(item.relativePath));
      const hasLocalFiles = (dirRelativePath: string): boolean =>
        files.some((file) => file.relativePath.startsWith(`${dirRelativePath}/`));
      const emptyDirs = decodedItems.filter((item) => item.isdir === 1 && !hasLocalFiles(item.relativePath));
      const emptyDirSet = new Set(emptyDirs.map((item) => item.relativePath));
      const dirsToDelete = emptyDirs.filter((item) => !emptyDirSet.has(posix.dirname(item.relativePath)));

      const deletePaths = [...extras.map((item) => item.path), ...dirsToDelete.map((item) => item.path)];
      if (deletePaths.length > 0) {
        await pcs.deleteMany(deletePaths);
      }
      if (extras.length > 0) {
        prunedPaths = extras.map((item) => item.relativePath);
        for (const extra of extras) {
          delete manifest.entries[extra.relativePath];
        }
      }
      prunedDirs = dirsToDelete.map((item) => item.relativePath);
      if (prunedPaths.length > 0 || prunedDirs.length > 0) {
        flusher.schedule();
      }
    }
  }

  if (!dryRun) {
    flusher.flush();
  }

  const uploaded = results.filter((result) => result.status === 'uploaded').length;
  const skipped = results.filter((result) => result.status === 'skipped').length;
  const failed = results.filter((result) => result.status === 'failed').length;

  return {
    localRoot,
    remoteRoot,
    dryRun,
    total: files.length,
    uploaded,
    skipped,
    failed,
    pruned: prunedPaths.length,
    prunedPaths,
    prunedDirs,
    bytesUploaded,
    files: results,
  };
}

export const backupCommand = new Command('backup')
  .description('incremental backup local directory to remote directory')
  .argument('<local>', 'local directory')
  .argument('<remote>', 'remote directory')
  .option('-x, --exclude <patterns>', 'comma-separated glob patterns to exclude')
  .option('--dry-run', 'show what would be uploaded without uploading')
  .option('--prune', 'delete remote files that no longer exist locally')
  .option('--concurrency <number>', 'concurrent uploads', Number, 1)
  .option('--manifest <path>', 'manifest file path')
  .option('-t --token <token>', 'access token')
  .action(async (local, remote, options, command) => {
    const { pcs } = command;
    const summary = await runBackup(pcs, local, remote, {
      excludes: parseExcludePatterns(options.exclude),
      dryRun: options.dryRun === true,
      prune: options.prune === true,
      concurrency: options.concurrency,
      manifestPath: options.manifest,
    });

    if (isJsonMode(command)) {
      printJson(summary);
    } else {
      for (const file of summary.files) {
        if (file.status === 'failed') {
          console.log(`${chalk.red('FAILED')} ${file.path}: ${file.error ?? ''}`);
        }
      }
      if (summary.pruned > 0) {
        console.log(`${chalk.yellow('Pruned')} ${summary.prunedPaths.join(', ')}`);
      }
      if (summary.prunedDirs.length > 0) {
        console.log(`${chalk.yellow('Pruned directories')} ${summary.prunedDirs.join(', ')}`);
      }
      console.log(
        `${chalk.green('Backup complete')} total=${summary.total} uploaded=${summary.uploaded} skipped=${summary.skipped} failed=${summary.failed} pruned=${summary.pruned} bytes=${summary.bytesUploaded}${summary.dryRun ? ' (dry-run)' : ''}`,
      );
    }

    if (summary.failed > 0) {
      throw new Error(`Backup finished with ${summary.failed} failed file(s)`);
    }
  });
