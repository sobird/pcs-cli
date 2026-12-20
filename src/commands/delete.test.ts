import { describe, expect, it } from 'bun:test';

import { findMissingPaths } from './delete';

describe('findMissingPaths', () => {
  it('checks paths concurrently and keeps the order of missing paths', async () => {
    let active = 0;
    let maxActive = 0;
    const pcs = {
      async exists(path: string) {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => {
          setTimeout(resolve, 5);
        });
        active -= 1;
        return path !== '/missing1' && path !== '/missing2';
      },
    };

    const missing = await findMissingPaths(pcs, ['/a', '/missing1', '/b', '/missing2']);

    expect(missing).toEqual(['/missing1', '/missing2']);
    expect(maxActive).toBeGreaterThan(1);
  });
});
