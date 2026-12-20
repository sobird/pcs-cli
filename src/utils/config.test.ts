import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isTokenExpired, tokenExpiryWarning, updateConfig, writeConfig } from './config';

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

  it('writeConfig replaces an existing file with 0600 permissions and leaves no temp files', async () => {
    writeFileSync(file, JSON.stringify({ old: true }), { mode: 0o644 });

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
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ access_token: 'a' });
    expect(readdirSync(dir)).toEqual(['config.json']);
  });

  it('detects expired tokens only when expires_at has passed', () => {
    expect(isTokenExpired({}, 1000)).toBe(false);
    expect(isTokenExpired({ expires_at: 2000 }, 1000)).toBe(false);
    expect(isTokenExpired({ expires_at: 1000 }, 1000)).toBe(true);
  });

  it('suggests refresh or init depending on whether refresh credentials exist', () => {
    expect(tokenExpiryWarning({ expires_at: 2000, secret: 's', refresh_token: 'r' }, 1000)).toBeUndefined();
    expect(tokenExpiryWarning({ expires_at: 1000, secret: 's', refresh_token: 'r' }, 1000)).toContain('pcs refresh');
    expect(tokenExpiryWarning({ expires_at: 1000, secret: '', refresh_token: '' }, 1000)).toContain('pcs init');
  });
});
