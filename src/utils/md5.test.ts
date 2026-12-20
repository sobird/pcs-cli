import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { computeFileMd5s, computeFileSliceMd5s } from './md5';

describe('computeFileSliceMd5s', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'md5-test-'));
    file = join(dir, 'data.bin');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('computes md5 per slice with a shorter last slice', async () => {
    writeFileSync(file, '1234567890');

    await expect(computeFileSliceMd5s(file, 4)).resolves.toEqual([
      '81dc9bdb52d04dc20036dbd8313ed055',
      '674f3c2c1a8a6f90461e8a66fb5550ba',
      '8613985ec49eb8f757ae6439e879bb2a',
    ]);
  });

  it('returns md5 of empty content for an empty file', async () => {
    writeFileSync(file, '');

    await expect(computeFileSliceMd5s(file, 4)).resolves.toEqual(['d41d8cd98f00b204e9800998ecf8427e']);
  });

  it('computes whole-file md5 alongside per-slice md5s in a single pass', async () => {
    writeFileSync(file, '1234567890');

    await expect(computeFileMd5s(file, 4)).resolves.toEqual({
      md5: 'e807f1fcf82d132f9bb018ca6738a19f',
      slices: [
        '81dc9bdb52d04dc20036dbd8313ed055',
        '674f3c2c1a8a6f90461e8a66fb5550ba',
        '8613985ec49eb8f757ae6439e879bb2a',
      ],
    });
  });

  it('computes the empty md5 for an empty file', async () => {
    writeFileSync(file, '');

    await expect(computeFileMd5s(file, 4)).resolves.toEqual({
      md5: 'd41d8cd98f00b204e9800998ecf8427e',
      slices: ['d41d8cd98f00b204e9800998ecf8427e'],
    });
  });
});
