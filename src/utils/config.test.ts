import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { updateConfig, writeConfig } from './config';

describe('config', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pcs-config-test-'));
    file = join(dir, 'config.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('updateConfig preserves existing fields and only overwrites given fields', async () => {
    writeFileSync(
      file,
      JSON.stringify({
        name: 'myapp',
        key: 'k',
        secret: 's',
        access_token: 'old-token',
        refresh_token: 'old-refresh',
      }),
    );

    const updated = await updateConfig(
      {
        access_token: 'new-token',
        refresh_token: 'new-refresh',
      },
      file,
    );

    const saved: unknown = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved).toEqual({
      name: 'myapp',
      key: 'k',
      secret: 's',
      access_token: 'new-token',
      refresh_token: 'new-refresh',
    });
    expect(updated.access_token).toBe('new-token');
    expect(updated.name).toBe('myapp');
  });

  it('writeConfig sets file permissions to 0600', async () => {
    await writeConfig(
      {
        name: 'myapp',
        key: 'k',
        secret: 's',
        access_token: 'a',
        refresh_token: 'r',
      },
      file,
    );

    expect(statSync(file).mode & 0o777).toBe(0o600);
  });
});
