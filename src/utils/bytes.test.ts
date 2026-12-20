import { describe, expect, it } from 'bun:test';

import { formatBytes } from './bytes';

describe('formatBytes', () => {
  it('formats byte sizes like the bytes package', () => {
    expect(formatBytes(0)).toBe('0B');
    expect(formatBytes(12)).toBe('12B');
    expect(formatBytes(1023)).toBe('1023B');
    expect(formatBytes(1024)).toBe('1KB');
    expect(formatBytes(1536)).toBe('1.5KB');
    expect(formatBytes(527700)).toBe('515.33KB');
    expect(formatBytes(1024 ** 2)).toBe('1MB');
    expect(formatBytes(1780694321586)).toBe('1.62TB');
    expect(formatBytes(3411277774848)).toBe('3.1TB');
  });
});
