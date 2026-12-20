import { describe, expect, it } from 'bun:test';

import { PCSApiError, withRetry } from './retry';

function axiosErrorWithStatus(status?: number): Error {
  const error = Object.assign(new Error('request failed'), {
    isAxiosError: true,
    response: status === undefined ? undefined : { status },
  });
  return error;
}

describe('withRetry', () => {
  it('retries retryable api errno 31034 and succeeds', async () => {
    let calls = 0;
    const result = await withRetry(
      () => {
        calls += 1;
        if (calls < 3) {
          return Promise.reject(new PCSApiError(31034, 'rate limited'));
        }
        return Promise.resolve('ok');
      },
      { attempts: 3, baseDelayMs: 0 },
    );

    expect(result).toBe('ok');
    expect(calls).toBe(3);
  });

  it('retries axios 5xx errors', async () => {
    let calls = 0;
    const result = await withRetry(
      () => {
        calls += 1;
        if (calls === 1) {
          return Promise.reject(axiosErrorWithStatus(503));
        }
        return Promise.resolve('ok');
      },
      { attempts: 2, baseDelayMs: 0 },
    );

    expect(result).toBe('ok');
    expect(calls).toBe(2);
  });

  it('does not retry non-retryable errors', async () => {
    let calls = 0;
    await expect(
      withRetry(
        () => {
          calls += 1;
          return Promise.reject(new PCSApiError(2, 'invalid param'));
        },
        { attempts: 3, baseDelayMs: 0 },
      ),
    ).rejects.toThrow('errno 2');

    expect(calls).toBe(1);
  });

  it('stops after the configured attempts', async () => {
    let calls = 0;
    await expect(
      withRetry(
        () => {
          calls += 1;
          return Promise.reject(new PCSApiError(111, 'busy'));
        },
        { attempts: 2, baseDelayMs: 0 },
      ),
    ).rejects.toThrow('errno 111');

    expect(calls).toBe(2);
  });
});
