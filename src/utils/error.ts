import { isAxiosError } from 'axios';
import chalk from 'chalk';
import { CommanderError } from 'commander';

interface PCSErrorData {
  error_code?: string | number;
  error_msg?: string;
  statusCode?: string | number;
  statusMessage?: string;
  error?: string;
  error_description?: string;
}

export function formatError(error: unknown): string {
  if (isAxiosError<PCSErrorData>(error)) {
    const data = error.response?.data;
    if (data) {
      if (data.error_code !== undefined || data.statusCode !== undefined) {
        return `error code ${data.error_code ?? data.statusCode} : ${data.error_msg ?? data.statusMessage ?? ''}`;
      }
      if (data.error !== undefined && data.error !== '') {
        return `OAuth error ${data.error} : ${data.error_description ?? ''}`;
      }
    }
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

export function handleError(error: unknown): void {
  if (error instanceof CommanderError) {
    // Commander has already printed help/version or its own error message.
    if (error.exitCode !== 0) {
      process.exitCode = error.exitCode;
    }
    return;
  }

  console.error(chalk.red(formatError(error)));
  process.exitCode = 1;
}
