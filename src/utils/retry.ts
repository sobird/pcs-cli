import { isAxiosError } from 'axios';

export const RETRYABLE_ERRNOS = new Set([31034, 111]);

export class PCSApiError extends Error {
  public readonly errno: number;
  public readonly errmsg: string;

  constructor(errno: number, errmsg = '') {
    super(`errno ${errno}: ${errmsg}`);
    this.name = 'PCSApiError';
    this.errno = errno;
    this.errmsg = errmsg;
  }
}

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
}

function isRetryable(error: unknown): boolean {
  if (error instanceof PCSApiError) {
    return RETRYABLE_ERRNOS.has(error.errno);
  }
  if (isAxiosError(error)) {
    if (error.response === undefined) {
      return true;
    }
    return error.response.status >= 500;
  }
  return false;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const attempts = options.attempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 300;
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      // oxlint-disable-next-line no-await-in-loop
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1 || !isRetryable(error)) {
        throw error;
      }
      if (baseDelayMs > 0) {
        // oxlint-disable-next-line no-await-in-loop
        await delay(baseDelayMs * 2 ** attempt);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
