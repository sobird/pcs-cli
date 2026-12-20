import { describe, expect, it } from 'bun:test';

import { openBrowser } from './open-browser';

describe('openBrowser', () => {
  it('returns true when the browser opener succeeds', async () => {
    const opened: string[] = [];
    const result = await openBrowser('https://example.com', async (url) => {
      opened.push(url);
    });

    expect(result).toBe(true);
    expect(opened).toEqual(['https://example.com']);
  });

  it('returns false instead of throwing when the opener fails', async () => {
    const result = await openBrowser('https://example.com', async () => {
      throw new Error('no browser available');
    });

    expect(result).toBe(false);
  });
});
