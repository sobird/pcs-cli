import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  collectLocalFiles,
  createManifestFlusher,
  manifestPathFor,
  normalizeRemoteRoot,
  parseExcludePatterns,
  readManifest,
  writeManifest,
  type BackupManifest,
} from './backup';

describe('backup helpers', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pcs-backup-utils-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('normalizes remote roots', () => {
    expect(normalizeRemoteRoot('backup')).toBe('/backup');
    expect(normalizeRemoteRoot('/backup/')).toBe('/backup');
    expect(normalizeRemoteRoot('/')).toBe('/');
  });

  it('parses comma separated exclude patterns', () => {
    expect(parseExcludePatterns(undefined)).toEqual([]);
    expect(parseExcludePatterns(' *.log, tmp/**, ')).toEqual(['*.log', 'tmp/**']);
  });

  it('collects files while skipping defaults and custom excludes', async () => {
    mkdirSync(join(dir, 'sub'), { recursive: true });
    mkdirSync(join(dir, '.git'), { recursive: true });
    mkdirSync(join(dir, 'node_modules/pkg'), { recursive: true });
    writeFileSync(join(dir, 'a.txt'), 'a');
    writeFileSync(join(dir, 'sub/b.txt'), 'b');
    writeFileSync(join(dir, '.hidden'), 'h');
    writeFileSync(join(dir, '.git/config'), 'git');
    writeFileSync(join(dir, 'node_modules/pkg/index.js'), 'js');
    writeFileSync(join(dir, '.DS_Store'), 'ds');
    writeFileSync(join(dir, 'debug.log'), 'log');

    const files = await collectLocalFiles(dir, ['*.log']);
    const paths = files.map((file) => file.relativePath);

    expect(paths).toHaveLength(3);
    expect(paths).toEqual(expect.arrayContaining(['a.txt', 'sub/b.txt', '.hidden']));
    expect(paths).not.toContain('debug.log');
    expect(paths).not.toContain('.git/config');
    expect(paths).not.toContain('node_modules/pkg/index.js');
    expect(paths).not.toContain('.DS_Store');
  });

  it('generates deterministic manifest paths and round-trips manifests', () => {
    const manifestPath = manifestPathFor('myapp', '/backup', dir);
    expect(manifestPath).toMatch(/[0-9a-f]{16}\.json$/u);

    expect(readManifest(manifestPath, '/local', '/backup')).toEqual({
      version: 1,
      localRoot: '/local',
      remoteRoot: '/backup',
      entries: {},
    });

    writeManifest(manifestPath, {
      version: 1,
      localRoot: '/local',
      remoteRoot: '/backup',
      entries: {
        'a.txt': {
          size: 3,
          mtimeMs: 100,
          md5: '47bce5c74f589f4867dbd57e9ca9f808',
          uploadedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    });
    const manifest = readManifest(manifestPath, '/local', '/backup');
    expect(manifest.entries['a.txt']).toEqual({
      size: 3,
      mtimeMs: 100,
      md5: '47bce5c74f589f4867dbd57e9ca9f808',
      uploadedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('reports the manifest path when the manifest file is corrupt', () => {
    const corruptedPath = join(dir, 'broken.json');
    writeFileSync(corruptedPath, '{ not json');

    expect(() => readManifest(corruptedPath, '/local', '/backup')).toThrow(corruptedPath);
  });

  it('flushes manifest writes in batches and only when changed', () => {
    const manifest: BackupManifest = { version: 1, localRoot: '/local', remoteRoot: '/backup', entries: {} };
    const writes: string[] = [];
    const flusher = createManifestFlusher('manifest.json', manifest, {
      flushEvery: 3,
      write: (filePath) => {
        writes.push(filePath);
      },
    });

    flusher.schedule();
    flusher.schedule();
    expect(writes).toHaveLength(0);

    flusher.schedule();
    expect(writes).toHaveLength(1);

    flusher.schedule();
    flusher.flush();
    expect(writes).toHaveLength(2);

    flusher.flush();
    expect(writes).toHaveLength(2);
  });
});
