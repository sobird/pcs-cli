import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

import { glob } from 'glob';

export interface BackupManifestEntry {
  size: number;
  mtimeMs: number;
  md5: string;
  uploadedAt: string;
}

export interface BackupManifest {
  version: 1;
  localRoot: string;
  remoteRoot: string;
  entries: Record<string, BackupManifestEntry>;
}

export interface BackupFile {
  relativePath: string;
  absolutePath: string;
  size: number;
  mtimeMs: number;
}

export const DEFAULT_EXCLUDE_PATTERNS = [
  '.git/**',
  '**/.git/**',
  'node_modules/**',
  '**/node_modules/**',
  '.DS_Store',
  '**/.DS_Store',
];

export function parseExcludePatterns(value: string | undefined): string[] {
  if (value === undefined || value.trim() === '') {
    return [];
  }
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

export function normalizeRemoteRoot(remote: string): string {
  const normalized = posix.resolve('/', remote.trim());
  return normalized === '/' ? '/' : normalized.replace(/\/+$/u, '');
}

export function manifestPathFor(pcsName: string, remoteRoot: string, manifestsDir: string): string {
  const hash = createHash('sha256').update(`${pcsName}:${remoteRoot}`).digest('hex').slice(0, 16);
  return join(manifestsDir, `${hash}.json`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function createEmptyManifest(localRoot: string, remoteRoot: string): BackupManifest {
  return { version: 1, localRoot, remoteRoot, entries: {} };
}

export function readManifest(filePath: string, localRoot: string, remoteRoot: string): BackupManifest {
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
    if (!isRecord(parsed) || !isRecord(parsed.entries)) {
      return createEmptyManifest(localRoot, remoteRoot);
    }

    const entries: Record<string, BackupManifestEntry> = {};
    for (const [filePathKey, value] of Object.entries(parsed.entries)) {
      if (
        isRecord(value) &&
        typeof value.size === 'number' &&
        typeof value.mtimeMs === 'number' &&
        typeof value.md5 === 'string' &&
        typeof value.uploadedAt === 'string'
      ) {
        entries[filePathKey] = {
          size: value.size,
          mtimeMs: value.mtimeMs,
          md5: value.md5,
          uploadedAt: value.uploadedAt,
        };
      }
    }
    return { version: 1, localRoot, remoteRoot, entries };
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return createEmptyManifest(localRoot, remoteRoot);
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`failed to read manifest ${filePath}: ${message}`, { cause: error });
  }
}

export function writeManifest(filePath: string, manifest: BackupManifest): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(manifest, null, 2), { encoding: 'utf8', mode: 0o600 });
}

export interface ManifestFlushOptions {
  flushEvery?: number;
  write?: (filePath: string, manifest: BackupManifest) => void;
}

export interface ManifestFlusher {
  /** Mark the manifest dirty; writes immediately every `flushEvery` changes. */
  schedule: () => void;
  /** Write pending changes, if any. */
  flush: () => void;
}

export function createManifestFlusher(
  filePath: string,
  manifest: BackupManifest,
  options: ManifestFlushOptions = {},
): ManifestFlusher {
  const flushEvery = Math.max(1, options.flushEvery ?? 25);
  const write = options.write ?? writeManifest;
  let pending = 0;
  let dirty = false;

  const flush = (): void => {
    if (!dirty) {
      return;
    }
    write(filePath, manifest);
    pending = 0;
    dirty = false;
  };

  return {
    schedule() {
      dirty = true;
      pending += 1;
      if (pending >= flushEvery) {
        flush();
      }
    },
    flush,
  };
}

export async function collectLocalFiles(localRoot: string, excludePatterns: string[] = []): Promise<BackupFile[]> {
  const relativePaths = await glob('**/*', {
    cwd: localRoot,
    nodir: true,
    dot: true,
    ignore: [...DEFAULT_EXCLUDE_PATTERNS, ...excludePatterns],
  });
  const files = relativePaths.map((relative) => {
    const relativePath = relative.split('\\').join('/');
    const absolutePath = join(localRoot, relativePath);
    const stat = statSync(absolutePath);
    return {
      relativePath,
      absolutePath,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
    };
  });
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return files;
}
