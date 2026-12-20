import { describe, expect, it } from 'bun:test';

import { assertRefreshCredentials } from './refresh';

describe('assertRefreshCredentials', () => {
  it('throws a re-init hint when key, secret or refresh token is missing', () => {
    expect(() => assertRefreshCredentials({ key: 'k', secret: '', refreshToken: '' })).toThrow('pcs init');
    expect(() => assertRefreshCredentials({ key: '', secret: 's', refreshToken: 'r' })).toThrow('pcs init');
    expect(() => assertRefreshCredentials({ key: 'k', secret: 's', refreshToken: '' })).toThrow('pcs init');
  });

  it('passes when all refresh credentials are present', () => {
    expect(() => assertRefreshCredentials({ key: 'k', secret: 's', refreshToken: 'r' })).not.toThrow();
  });
});
