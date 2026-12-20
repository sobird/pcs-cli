import { chmod } from 'node:fs/promises';

import { PCS_CONF } from './constants';
import { readJSON, writeJSON } from './json';

export interface PCSConfig {
  name: string;
  key: string;
  secret: string;
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  scope?: string;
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
