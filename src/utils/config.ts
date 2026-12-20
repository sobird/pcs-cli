import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { PCS_CONF } from './constants';

export interface PCSConfig {
  name: string;
  key: string;
  secret: string;
  access_token: string;
  refresh_token: string;
  expires_in?: number;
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
  try {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`写入文件失败: ${error.message}`, { cause: error });
    }
  }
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
