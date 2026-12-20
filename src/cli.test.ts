import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { version } from '../package.json';

const binPath = fileURLToPath(new URL('../bin/dev.ts', import.meta.url));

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

describe('CLI integration', () => {
  let emptyHome: string;

  beforeEach(() => {
    emptyHome = mkdtempSync(join(tmpdir(), 'pcs-cli-test-'));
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
});
