import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const binPath = join(projectRoot, 'src/cli.ts');
const configPath = join(homedir(), '.pcs/config.json');

interface FileItem {
  fs_id: number;
  path: string;
  server_filename?: string;
  size: number;
  isdir: 0 | 1;
  category?: number;
  server_mtime: number;
}

interface MkdirResult {
  errno: number;
  path?: string;
}

interface FileManagerResult {
  errno: number;
  info?: Array<{ errno: number; path: string }>;
}

interface SearchResult {
  errno: number;
  list: FileItem[];
  has_more?: number;
}

interface CategoryResult {
  errno: number;
  list?: FileItem[];
  has_more?: number;
}

interface FileMetaItem {
  fs_id: number;
  filename?: string;
  dlink?: string;
  size?: number;
}

interface SemanticResult {
  errno: number;
  list?: FileItem[];
}

interface UserInfo {
  errno: number;
  uk: number;
  baidu_name: string;
}

interface BackupSummary {
  total: number;
  uploaded: number;
  skipped: number;
  failed: number;
  pruned: number;
  prunedDirs?: string[];
  bytesUploaded: number;
}

let stepCount = 0;
function step(name: string): void {
  stepCount += 1;
  console.log(`\n[${stepCount}] ${name}`);
}

function runCli(args: string[], options: { cwd?: string } = {}): string {
  const result = spawnSync(process.execPath, [binPath, ...args], {
    encoding: 'utf8',
    cwd: options.cwd ?? projectRoot,
    env: process.env,
    maxBuffer: 50 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(
      `pcs ${args.join(' ')} exited with ${String(result.status)}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
  }
  return result.stdout ?? '';
}

function runCliFailure(
  args: string[],
  options: { cwd?: string } = {},
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [binPath, ...args], {
    encoding: 'utf8',
    cwd: options.cwd ?? projectRoot,
    env: process.env,
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function runJson<T>(args: string[], options: { cwd?: string } = {}): T {
  const output = runCli([...args, '--json'], options);
  const parsed: T = JSON.parse(output);
  return parsed;
}

function md5FileSync(filePath: string): string {
  return createHash('md5').update(readFileSync(filePath)).digest('hex');
}

async function main(): Promise<void> {
  if (!existsSync(configPath)) {
    throw new Error(`pcs config not found at ${configPath}; run "pcs init" first`);
  }

  const keep = process.env.PCS_E2E_KEEP === '1';
  const token = Date.now().toString(36);
  const remoteDir = `/pcs-e2e-${token}`;
  const localDir = mkdtempSync(join(tmpdir(), 'pcs-e2e-'));
  const downloadDir = join(localDir, 'download');
  const smallName = `small-${token}.txt`;
  const bigName = `big-${token}.bin`;
  const unicodeName = `中文 文件-${token}.txt`;
  const smallContent = `hello pcs e2e ${token}\n`;
  const unicodeContent = `unicode pcs e2e ${token}`;
  const bigSize = 4 * 1024 * 1024 + 300;
  const bigContent = Buffer.alloc(bigSize, 0x42);
  writeFileSync(join(localDir, smallName), smallContent);
  writeFileSync(join(localDir, unicodeName), unicodeContent);
  writeFileSync(join(localDir, bigName), bigContent);

  let remoteCleaned = false;
  try {
    step('user info');
    const user = runJson<UserInfo>(['user']);
    assert.equal(user.errno, 0);
    assert.ok(typeof user.uk === 'number' && user.uk > 0, 'expected numeric uk');
    console.log(`  user: ${user.baidu_name} (${user.uk})`);

    step('quota');
    const quota = runJson<{ quota: number; used: number }>(['quota']);
    assert.ok(quota.quota > 0, 'expected positive quota');
    assert.ok(quota.used >= 0, 'expected non-negative used');
    console.log(`  quota: ${quota.used}/${quota.quota}`);

    step('list root');
    const rootItems = runJson<FileItem[]>(['list', '/', '--limit', '5']);
    assert.ok(Array.isArray(rootItems), 'expected array from list');
    console.log(`  root items: ${rootItems.length}`);

    step('mkdir');
    const dirRes = runJson<MkdirResult>(['mkdir', remoteDir]);
    assert.equal(dirRes.errno, 0);
    assert.ok(dirRes.path?.endsWith(remoteDir) === true, 'mkdir should return created path');
    const subRes = runJson<MkdirResult>(['mkdir', `${remoteDir}/sub`]);
    assert.equal(subRes.errno, 0);
    console.log(`  created ${remoteDir} and sub`);

    step('upload small file (single-step)');
    runCli(['upload', smallName, remoteDir], { cwd: localDir });
    step('upload large file (multi-slice)');
    runCli(['upload', bigName, remoteDir], { cwd: localDir });

    step('upload file with unicode and space in name');
    runCli(['upload', unicodeName, remoteDir], { cwd: localDir });

    step('list remote dir');
    const listed = runJson<FileItem[]>(['list', remoteDir]);
    const listedFiles = listed.filter((item) => item.isdir === 0);
    assert.equal(listedFiles.length, 3, 'expected 3 uploaded files');
    assert.ok(
      listed.some((item) => item.isdir === 1 && item.path.endsWith('/sub')),
      'expected sub directory in listing',
    );
    const smallItem = listedFiles.find((item) => item.server_filename === smallName || item.path.endsWith(smallName));
    const bigItem = listedFiles.find((item) => item.server_filename === bigName || item.path.endsWith(bigName));
    assert.ok(smallItem !== undefined, 'small file should be listed');
    assert.ok(bigItem !== undefined, 'big file should be listed');
    assert.equal(smallItem.size, Buffer.byteLength(smallContent));
    assert.equal(bigItem.size, bigSize);

    step('list pagination');
    const page1 = runJson<FileItem[]>(['list', remoteDir, '--start', '0', '--limit', '1']);
    const page2 = runJson<FileItem[]>(['list', remoteDir, '--start', '1', '--limit', '1']);
    assert.equal(page1.length, 1);
    assert.equal(page2.length, 1);
    assert.notEqual(page1[0].fs_id, page2[0].fs_id);

    step('list --tree');
    const tree = runJson<FileItem[]>(['list', remoteDir, '--tree', '--max-pages', '1']);
    assert.ok(
      tree.some((item) => item.path.endsWith(smallName)),
      'tree should include small file',
    );
    assert.ok(
      tree.some((item) => item.path.endsWith(bigName)),
      'tree should include big file',
    );

    step('search');
    const search = runJson<SearchResult>(['search', token]);
    assert.equal(search.errno, 0);
    assert.ok(
      search.list.some((item) => item.path.endsWith(smallName)),
      'search should find small file',
    );
    assert.ok(
      search.list.some((item) => item.path.endsWith(bigName)),
      'search should find big file',
    );

    step('meta (legacy) and metas (filemetas)');
    const meta = runJson<{ fs_id: number }>(['meta', `${remoteDir}/${smallName}`]);
    assert.equal(meta.fs_id, smallItem.fs_id);
    const metas = runJson<FileMetaItem[]>(['metas', String(smallItem.fs_id), '--dlink']);
    assert.equal(metas.length, 1);
    assert.equal(metas[0].fs_id, smallItem.fs_id);
    assert.ok(typeof metas[0].dlink === 'string' && metas[0].dlink.startsWith('http'), 'expected dlink');
    const metaText = runCli(['meta', `${remoteDir}/${smallName}`]);
    assert.ok(metaText.includes(`fs_id: ${String(smallItem.fs_id)}`), 'meta text output should include fs_id');

    step('copy + rename + move');
    const copied = runJson<FileManagerResult>([
      'copy',
      `${remoteDir}/${smallName}`,
      `${remoteDir}/sub`,
      '--newname',
      'copied.txt',
    ]);
    assert.equal(copied.errno, 0);
    const renamed = runJson<FileManagerResult>(['rename', `${remoteDir}/sub/copied.txt`, 'renamed.txt']);
    assert.equal(renamed.errno, 0);
    const moved = runJson<FileManagerResult>([
      'move',
      `${remoteDir}/sub/renamed.txt`,
      remoteDir,
      '--newname',
      'moved.txt',
    ]);
    assert.equal(moved.errno, 0);
    const subList = runJson<FileItem[]>(['list', `${remoteDir}/sub`]);
    assert.equal(subList.length, 0, 'sub dir should be empty after move');

    step('category');
    const category = smallItem.category ?? 4;
    const categoryResult = runJson<CategoryResult>(['category', String(category), '--dir', remoteDir]);
    assert.equal(categoryResult.errno, 0);
    assert.ok(
      (categoryResult.list ?? []).some((item) => item.path.endsWith('moved.txt')),
      'category list should include moved.txt',
    );

    step('media docs');
    const docs = runJson<FileItem[]>(['media', 'docs', '--dir', remoteDir, '--no-recursive']);
    assert.ok(Array.isArray(docs), 'expected array from media docs');
    assert.ok(
      docs.some((item) => item.path.endsWith('moved.txt')),
      'docs media should include moved.txt',
    );

    step('semantic search');
    const semantic = runJson<SemanticResult>(['semantic', 'hello pcs e2e', '--num', '5']);
    assert.equal(semantic.errno, 0);
    assert.ok(Array.isArray(semantic.list), 'expected list from semantic search');

    step('download (dlink flow, recursive)');
    runCli(['download', remoteDir, downloadDir]);
    const relativeDir = remoteDir.replace(/^\//u, '');
    const downloadedSmall = join(downloadDir, relativeDir, 'moved.txt');
    const downloadedBig = join(downloadDir, relativeDir, bigName);
    const downloadedUnicode = join(downloadDir, relativeDir, unicodeName);
    assert.ok(existsSync(downloadedSmall), 'moved.txt should be downloaded');
    assert.ok(existsSync(downloadedBig), 'big file should be downloaded');
    assert.ok(existsSync(downloadedUnicode), 'unicode-named file should be downloaded with decoded local name');
    assert.equal(readFileSync(downloadedSmall, 'utf8'), smallContent);
    assert.equal(readFileSync(downloadedUnicode, 'utf8'), unicodeContent);
    assert.equal(statSync(downloadedBig).size, bigSize);
    assert.equal(md5FileSync(downloadedBig), md5FileSync(join(localDir, bigName)));

    step('download single file');
    const singleTarget = join(localDir, 'single-download.txt');
    runCli(['download', `${remoteDir}/${unicodeName}`, singleTarget]);
    assert.equal(readFileSync(singleTarget, 'utf8'), unicodeContent);

    step('incremental backup');
    const backupSource = join(localDir, 'backup-src');
    const backupManifest = join(localDir, 'backup-manifest.json');
    mkdirSync(join(backupSource, 'sub'), { recursive: true });
    writeFileSync(join(backupSource, 'b1.txt'), `backup-1-${token}`);
    writeFileSync(join(backupSource, 'sub/b2.txt'), `backup-2-${token}`);
    const backupRemote = `${remoteDir}/backup-src`;
    const backupFirst = runJson<BackupSummary>(['backup', backupSource, backupRemote, '--manifest', backupManifest]);
    assert.equal(backupFirst.failed, 0);
    assert.equal(backupFirst.uploaded, 2);
    assert.equal(backupFirst.skipped, 0);
    const backupSecond = runJson<BackupSummary>(['backup', backupSource, backupRemote, '--manifest', backupManifest]);
    assert.equal(backupSecond.failed, 0);
    assert.equal(backupSecond.uploaded, 0);
    assert.equal(backupSecond.skipped, 2);
    const backupList = runJson<FileItem[]>(['list', backupRemote, '--tree']);
    assert.ok(backupList.some((item) => item.path.endsWith('backup-src/b1.txt')));
    assert.ok(backupList.some((item) => item.path.endsWith('backup-src/sub/b2.txt')));
    rmSync(join(backupSource, 'sub/b2.txt'));
    const backupPruned = runJson<BackupSummary>([
      'backup',
      backupSource,
      backupRemote,
      '--manifest',
      backupManifest,
      '--prune',
    ]);
    assert.equal(backupPruned.pruned, 1);
    assert.equal(backupPruned.failed, 0);
    assert.deepEqual(backupPruned.prunedDirs, ['sub']);
    const backupListAfterPrune = runJson<FileItem[]>(['list', backupRemote, '--tree']);
    assert.ok(!backupListAfterPrune.some((item) => item.path.endsWith('backup-src/sub/b2.txt')));
    const backupDirList = runJson<FileItem[]>(['list', backupRemote]);
    assert.ok(backupDirList.some((item) => item.path.endsWith('b1.txt')));
    assert.ok(!backupDirList.some((item) => item.path.endsWith('/sub')), 'empty remote dir should be pruned');

    step('batch delete files');
    const deleted = runJson<FileManagerResult>(['rm', `${remoteDir}/moved.txt`, `${remoteDir}/${bigName}`]);
    assert.equal(deleted.errno, 0);
    const afterDelete = runJson<FileItem[]>(['list', remoteDir]);
    assert.ok(
      !afterDelete.some((item) => item.path.endsWith('moved.txt') || item.path.endsWith(bigName)),
      'deleted files should be gone',
    );

    step('delete remote test directory');
    const cleanup = runJson<FileManagerResult>(['rm', remoteDir]);
    assert.equal(cleanup.errno, 0);
    remoteCleaned = true;

    step('CLI validation before API calls');
    const allStartConflict = runCliFailure(['list', '--all', '--start', '5']);
    assert.notEqual(allStartConflict.status, 0);
    assert.ok(allStartConflict.stderr.includes('--start cannot be used with --all'));
    const treeStartConflict = runCliFailure(['list', '--tree', '--start', '5']);
    assert.notEqual(treeStartConflict.status, 0);
    assert.ok(treeStartConflict.stderr.includes('--start cannot be used with --tree'));

    step('completion');
    const completion = runCli(['completion', 'zsh']);
    assert.ok(completion.includes('#compdef pcs'));

    console.log(`\nE2E passed (${stepCount} steps)`);
  } finally {
    if (!remoteCleaned && !keep) {
      try {
        runCli(['rm', remoteDir]);
      } catch (error) {
        console.error(`failed to cleanup remote dir ${remoteDir}:`, error);
      }
    }
    if (keep) {
      console.log(`kept remote dir ${remoteDir} and local dir ${localDir}`);
    } else {
      rmSync(localDir, { recursive: true, force: true });
    }
  }
}

await main();
