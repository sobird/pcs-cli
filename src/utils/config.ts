import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { PCS_CONF } from './constants';

export interface PCSConfig {
  name: string;
  key: string;
  secret: string;
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  /** Epoch milliseconds when access_token expires. */
  expires_at?: number;
  scope?: string;
}

async function readJSON<T = unknown>(filePath: string): Promise<T> {
  try {
    const content = await readFile(filePath, 'utf8');
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
    return JSON.parse(content) as T;
  } catch (error) {
    if (error instanceof Error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`文件不存在: ${filePath}`, { cause: error });
    }

    if (error instanceof SyntaxError) {
      throw new Error(`JSON 格式错误: ${error.message}`, { cause: error });
    }

    throw error;
  }
}

async function writeJSON(filePath: string, data: unknown): Promise<void> {
  const tempPath = `${filePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
    await writeFile(tempPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`写入文件失败: ${message}`, { cause: error });
  }
}

export function isTokenExpired(config: { expires_at?: number }, now = Date.now()): boolean {
  return typeof config.expires_at === 'number' && now >= config.expires_at;
}

export function tokenExpiryWarning(
  config: { expires_at?: number; refresh_token: string; secret: string },
  now = Date.now(),
): string | undefined {
  if (!isTokenExpired(config, now)) {
    return undefined;
  }
  return config.secret !== '' && config.refresh_token !== ''
    ? 'access_token has expired; run "pcs refresh" to renew it'
    : 'access_token has expired; run "pcs init" to re-authorize';
}

export async function readConfig(filePath = PCS_CONF): Promise<PCSConfig> {
  return readJSON<PCSConfig>(filePath);
}

export async function writeConfig(config: Partial<PCSConfig>, filePath = PCS_CONF): Promise<void> {
  await writeJSON(filePath, config);
  await chmod(filePath, 0o600);
}

export async function updateConfig(updates: Partial<PCSConfig>, filePath = PCS_CONF): Promise<Partial<PCSConfig>> {
  const current = await readJSON<Partial<PCSConfig>>(filePath);
  const next: Partial<PCSConfig> = { ...current, ...updates };
  await writeConfig(next, filePath);
  return next;
}
