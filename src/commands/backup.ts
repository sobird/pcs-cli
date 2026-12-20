import { existsSync, statSync } from 'node:fs';
import { join, posix, resolve as resolvePath } from 'node:path';

import chalk from 'chalk';
import { Command } from 'commander';

import {
  collectLocalFiles,
  manifestPathFor,
  normalizeRemoteRoot,
  parseExcludePatterns,
  readManifest,
  writeManifest,
} from '../utils/backup';
import { PCS_HOME } from '../utils/constants';
import { md5OfRange } from '../utils/md5';
import { isJsonMode, printJson } from '../utils/output';
import { type RetryOptions } from '../utils/retry';
import { uploadLocalFile, type UploadablePCS } from './upload';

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
  bytesUploaded: number;
  files: BackupFileResult[];
}

export interface BackupOptions {
  excludes?: string[];
  dryRun?: boolean;
  concurrency?: number;
  manifestPath?: string;
  sliceSize?: number;
  retry?: RetryOptions;
}

export async function runBackup(
  pcs: UploadablePCS & { name?: string },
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
      const md5 = await md5OfRange(file.absolutePath, 0, file.size);
      if (existing !== undefined && existing.size === file.size && existing.md5 === md5) {
        existing.mtimeMs = file.mtimeMs;
        writeManifest(manifestPath, manifest);
        return { path: file.relativePath, status: 'skipped', size: file.size };
      }

      const remoteDir = posix.dirname(posix.join(remoteRoot, file.relativePath));
      await uploadLocalFile(pcs, file.absolutePath, remoteDir, {
        ondup: 'overwrite',
        quiet: true,
        sliceConcurrency: concurrency,
        sliceSize: options.sliceSize,
        retry: options.retry,
      });
      manifest.entries[file.relativePath] = {
        size: file.size,
        mtimeMs: file.mtimeMs,
        md5,
        uploadedAt: new Date().toISOString(),
      };
      writeManifest(manifestPath, manifest);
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

  if (!dryRun) {
    writeManifest(manifestPath, manifest);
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
  .option('--concurrency <number>', 'concurrent uploads', Number, 1)
  .option('--manifest <path>', 'manifest file path')
  .option('-t --token <token>', 'access token')
  .action(async (local, remote, options, command) => {
    const { pcs } = command;
    const summary = await runBackup(pcs, local, remote, {
      excludes: parseExcludePatterns(options.exclude),
      dryRun: options.dryRun === true,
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
      console.log(
        `${chalk.green('Backup complete')} total=${summary.total} uploaded=${summary.uploaded} skipped=${summary.skipped} failed=${summary.failed} bytes=${summary.bytesUploaded}${summary.dryRun ? ' (dry-run)' : ''}`,
      );
    }

    if (summary.failed > 0) {
      throw new Error(`Backup finished with ${summary.failed} failed file(s)`);
    }
  });
