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

/**
 * Compute per-slice MD5s serially so only one slice is buffered at a time.
 */
export async function computeFileSliceMd5s(filePath: string, sliceSize: number, fileSize?: number): Promise<string[]> {
  const size = fileSize ?? statSync(filePath).size;
  if (size === 0) {
    return [createHash('md5').digest('hex')];
  }

  const md5s: string[] = [];
  for (let start = 0; start < size; start += sliceSize) {
    const endExclusive = Math.min(start + sliceSize, size);
    // oxlint-disable-next-line no-await-in-loop
    md5s.push(await md5OfRange(filePath, start, endExclusive));
  }
  return md5s;
}
