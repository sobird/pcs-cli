import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';

export async function md5OfRange(filePath: string, start: number, endExclusive: number): Promise<string> {
  const hash = createHash('md5');
  if (endExclusive > start) {
    await pipeline(createReadStream(filePath, { start, end: endExclusive - 1 }), hash);
  }
  return hash.digest('hex');
}

export interface FileMd5s {
  md5: string;
  slices: string[];
}

/**
 * Compute per-slice MD5s and the whole-file MD5 in a single pass so the file is only read once.
 */
export async function computeFileMd5s(filePath: string, sliceSize: number, fileSize?: number): Promise<FileMd5s> {
  const size = fileSize ?? statSync(filePath).size;
  if (size <= 0) {
    const empty = createHash('md5').digest('hex');
    return { md5: empty, slices: [empty] };
  }

  const whole = createHash('md5');
  const slices: string[] = [];
  for (let start = 0; start < size; start += sliceSize) {
    const endExclusive = Math.min(start + sliceSize, size);
    const sliceHash = createHash('md5');
    const stream = createReadStream(filePath, { start, end: endExclusive - 1 });
    // oxlint-disable-next-line no-await-in-loop
    for await (const chunk of stream) {
      const buffer = chunk as Buffer;
      sliceHash.update(buffer);
      whole.update(buffer);
    }
    slices.push(sliceHash.digest('hex'));
  }
  return { md5: whole.digest('hex'), slices };
}

/**
 * Compute per-slice MD5s serially so only one slice is buffered at a time.
 */
export async function computeFileSliceMd5s(filePath: string, sliceSize: number, fileSize?: number): Promise<string[]> {
  const { slices } = await computeFileMd5s(filePath, sliceSize, fileSize);
  return slices;
}
