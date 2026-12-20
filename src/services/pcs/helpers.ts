import { isAxiosError } from 'axios';

import { PCSApiError } from '../../utils/retry';
import type { OndupStrategy, PCSSliceUploadResponse, PCSUploadResponse } from './types';

export function axiosErrorCode(error: unknown): number {
  if (!isAxiosError(error)) {
    return 0;
  }
  const data: unknown = error.response?.data;
  if (typeof data === 'object' && data !== null && 'error_code' in data) {
    return Number(data.error_code);
  }
  return 0;
}

export const ONDUP_STRATEGIES: readonly OndupStrategy[] = ['fail', 'newcopy', 'overwrite', 'skip'];

export function isOndupStrategy(value: string): value is OndupStrategy {
  return ONDUP_STRATEGIES.some((strategy) => strategy === value);
}

export const XPAN_BASE_URL = 'https://pan.baidu.com/rest/2.0';

export const UPLOAD_SLICE_SIZE = 4 * 1024 * 1024;

export function ensureOk<T>(data: T): T {
  if (typeof data === 'object' && data !== null && 'errno' in data) {
    const errno = data.errno;
    if (typeof errno === 'number' && errno !== 0) {
      const errmsg = 'errmsg' in data && typeof data.errmsg === 'string' ? data.errmsg : '';
      throw new PCSApiError(errno, errmsg);
    }
  }
  return data;
}

// request_id is a 19-digit integer; stringify it before JSON.parse to avoid precision loss.
export function parseResponseData(data: unknown): unknown {
  if (typeof data !== 'string' || data === '') {
    return data;
  }
  const patched = data.replace(/"request_id":\s*(\d+)(?=[,}\s])/gu, '"request_id":"$1"');
  const parsed: unknown = JSON.parse(patched);
  return parsed;
}

export function isUploadResponse(value: unknown): value is PCSUploadResponse {
  return typeof value === 'object' && value !== null && 'md5' in value;
}

export function isSliceUploadResponse(value: unknown): value is PCSSliceUploadResponse {
  return typeof value === 'object' && value !== null && 'md5' in value && typeof value.md5 === 'string';
}

export function uploadErrorMessage(body: unknown, statusCode: number): string {
  if (typeof body === 'object' && body !== null && 'error_msg' in body) {
    return String(body.error_msg);
  }
  return `HTTP ${statusCode}`;
}
