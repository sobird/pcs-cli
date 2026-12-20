import chalk from 'chalk';
import { Command } from 'commander';

import { DeviceCodeGrant } from '../services/auth';
import { updateConfig } from '../utils/config';

export const refreshCommand = new Command('refresh')
  .description('refresh token')
  .option('-k, --key <string>', 'app key')
  .option('-s, --secret <string>', 'app secret')
  .option('-t --refresh-token <refresh token>', 'refresh token')
  .action(async (options) => {
    const oauth = new DeviceCodeGrant({
      client_id: options.key ?? '',
      client_secret: options.secret ?? '',
    });

    const tokens = await oauth.refreshToken(options.refreshToken ?? '');

    // 仅更新 token 字段，保留 name/key/secret 等已有配置
    await updateConfig({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_in: tokens.expires_in,
      scope: tokens.scope,
    });

    console.log(chalk.green('Successfully refreshed token'));
  });
