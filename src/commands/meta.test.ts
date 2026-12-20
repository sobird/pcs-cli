import { describe, expect, it } from 'bun:test';

import { formatMeta } from './meta';

describe('formatMeta', () => {
  it('formats the main meta fields for terminal output', () => {
    const output = formatMeta({
      fs_id: 123,
      path: '/docs/a.txt',
      size: 1024,
      md5: 'abc',
      server_mtime: 0,
      dlink: 'https://example.com/dlink',
    });

    expect(output).toContain('fs_id: 123');
    expect(output).toContain('path: /docs/a.txt');
    expect(output).toContain('size: 1KB');
    expect(output).toContain('md5: abc');
    expect(output).toContain('dlink: https://example.com/dlink');
  });

  it('falls back to filename when path is missing and decodes encoded paths', () => {
    const output = formatMeta({ fs_id: 1, filename: '/docs/%E4%B8%AD.txt' });

    expect(output).toContain('path: /docs/中.txt');
    expect(output).not.toContain('size:');
  });
});
