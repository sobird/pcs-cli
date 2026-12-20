import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { version } from '../package.json';

const binPath = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

function runCli(args: string[], env: Record<string, string | undefined> = {}) {
  const result = spawnSync(process.execPath, [binPath, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function writeValidConfig(home: string, overrides: Record<string, unknown> = {}): void {
  mkdirSync(join(home, '.pcs'), { recursive: true });
  writeFileSync(
    join(home, '.pcs', 'config.json'),
    JSON.stringify({
      name: 'myapp',
      key: 'k',
      secret: '',
      access_token: 'token',
      refresh_token: '',
      ...overrides,
    }),
  );
}

describe('CLI integration', () => {
  let emptyHome: string;

  beforeEach(() => {
    emptyHome = mkdtempSync(join(tmpdir(), 'pcs-test-'));
  });

  afterEach(() => {
    rmSync(emptyHome, { recursive: true, force: true });
  });

  it('prints version', () => {
    const { status, stdout } = runCli(['--version']);

    expect(status).toBe(0);
    expect(stdout.trim()).toBe(version);
  });

  it('prints help with commands and global --json option', () => {
    const { status, stdout } = runCli(['--help']);

    expect(status).toBe(0);
    expect(stdout).toContain('Usage: pcs');
    expect(stdout).toContain('--json');
    expect(stdout).toContain('semantic');
    expect(stdout).toContain('completion');
  });

  it('generates zsh completion script', () => {
    const { status, stdout } = runCli(['completion', 'zsh']);

    expect(status).toBe(0);
    expect(stdout).toContain('#compdef pcs');
    expect(stdout).toContain("'list[list directory contents]'");
  });

  it('exits 1 with a message for unknown options', () => {
    const { status, stderr } = runCli(['list', '--unknown'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain("unknown option '--unknown'");
  });

  it('exits 1 and hints init when config is missing', () => {
    const { status, stderr } = runCli(['user'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain('Please use the "pcs init" command to initialize');
  });

  it('accepts --json after the subcommand', () => {
    const { status, stderr } = runCli(['user', '--json'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain('Please use the "pcs init" command to initialize');
    expect(stderr).not.toContain('unknown option');
  });

  it('reports invalid config json instead of the init hint', () => {
    mkdirSync(join(emptyHome, '.pcs'), { recursive: true });
    writeFileSync(join(emptyHome, '.pcs', 'config.json'), '{ broken');

    const { status, stderr } = runCli(['user'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain('JSON');
    expect(stderr).not.toContain('pcs init');
  });

  it('warns when the stored token has expired', () => {
    writeValidConfig(emptyHome, { expires_at: Date.now() - 1000 });

    const { status, stderr } = runCli(['list', '--all', '--start', '5'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain('access_token has expired');
    expect(stderr).toContain('--start cannot be used with --all');
  });

  it('rejects --all combined with a non-zero --start', () => {
    writeValidConfig(emptyHome);

    const { status, stderr } = runCli(['list', '--all', '--start', '5'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain('--start cannot be used with --all');
  });

  it('validates numeric options before calling the API', () => {
    writeValidConfig(emptyHome);
    const cases: [string[], string][] = [
      [['list', '--limit', '0'], 'limit must be'],
      [['list', '--start', '-1'], 'start must be'],
      [['media', 'images', '--page', '0'], 'page must be'],
      [['media', 'images', '--num', '0'], 'num must be'],
      [['semantic', 'x', '--num', '600'], 'num must be'],
      [['mkdir', '/a', '--rtype', '9'], 'rtype must be'],
      [['list', '--all', '--max-pages', '0'], 'max-pages must be'],
    ];

    for (const [args, message] of cases) {
      const { status, stderr } = runCli(args, { HOME: emptyHome });
      expect(status).toBe(1);
      expect(stderr).toContain(message);
    }
  });

  it('rejects --tree combined with a non-zero --start', () => {
    writeValidConfig(emptyHome);

    const { status, stderr } = runCli(['list', '--tree', '--start', '5'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain('--start cannot be used with --tree');
  });

  it('requires a value for the token option', () => {
    writeValidConfig(emptyHome);

    const { status, stderr } = runCli(['user', '-t'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain('argument missing');
  });

  it('fails when upload pattern matches no files', () => {
    writeValidConfig(emptyHome);

    const { status, stderr } = runCli(['upload', 'no-such-file-*.bin', '/'], { HOME: emptyHome });

    expect(status).toBe(1);
    expect(stderr).toContain('No files match');
  });
});
