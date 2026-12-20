import { describe, expect, it } from 'bun:test';

import { fetchFileMetas } from './metas';

describe('fetchFileMetas', () => {
  it('splits fsids into batches of at most 100 and flattens results', async () => {
    const calls: number[][] = [];
    const pcs = {
      async fileMetas(ids: number[]) {
        calls.push(ids);
        return { errno: 0, list: ids.map((fs_id) => ({ fs_id })) };
      },
    };
    const ids = Array.from({ length: 205 }, (_, index) => index + 1);

    const result = await fetchFileMetas(pcs, ids, { dlink: true });

    expect(calls.map((batch) => batch.length)).toEqual([100, 100, 5]);
    expect(result).toHaveLength(205);
    expect(result[0]?.fs_id).toBe(1);
    expect(result[204]?.fs_id).toBe(205);
  });

  it('makes a single call when 100 or fewer fsids are given', async () => {
    const calls: number[][] = [];
    const pcs = {
      async fileMetas(ids: number[]) {
        calls.push(ids);
        return { errno: 0, list: [{ fs_id: ids[0] ?? 0 }] };
      },
    };

    const result = await fetchFileMetas(pcs, [1, 2, 3]);

    expect(calls).toEqual([[1, 2, 3]]);
    expect(result).toEqual([{ fs_id: 1 }]);
  });
});
