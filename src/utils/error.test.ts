import { CommanderError } from 'commander';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

import { handleError } from './error';

function axiosErrorWithData(data: unknown): Error {
  return Object.assign(new Error('Request failed with status code 400'), {
    isAxiosError: true,
    response: { data },
  });
}

describe('handleError', () => {
  beforeEach(() => {
    process.exitCode = undefined;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.exitCode = undefined;
    vi.restoreAllMocks();
  });

  it('prints pcs api error code and message and sets exitCode 1', () => {
    handleError(axiosErrorWithData({ error_code: 110, error_msg: 'Invalid token' }));

    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('error code 110 : Invalid token'));
    expect(process.exitCode).toBe(1);
  });

  it('prints oauth error and description and sets exitCode 1', () => {
    handleError(axiosErrorWithData({ error: 'invalid_grant', error_description: 'refresh token invalid' }));

    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('OAuth error invalid_grant : refresh token invalid'));
    expect(process.exitCode).toBe(1);
  });

  it('prints plain error messages and sets exitCode 1', () => {
    handleError(new Error('something broke'));

    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('something broke'));
    expect(process.exitCode).toBe(1);
  });

  it('ignores commander errors with exit code 0 (help/version)', () => {
    handleError(new CommanderError(0, 'commander.helpDisplayed', '(outputHelp)'));

    expect(console.error).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });

  it('does not reprint commander errors that commander already printed', () => {
    handleError(new CommanderError(1, 'commander.unknownOption', 'error: unknown option \'--foo\''));

    expect(console.error).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });
});
