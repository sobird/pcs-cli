import { describe, expect, it } from 'bun:test';

import { createRenderThrottle } from './progress';

describe('createRenderThrottle', () => {
  it('allows the first render immediately and throttles subsequent ones', () => {
    let now = 1000;
    const shouldRender = createRenderThrottle(100, () => now);

    expect(shouldRender()).toBe(true);
    now = 1050;
    expect(shouldRender()).toBe(false);
    now = 1099;
    expect(shouldRender()).toBe(false);
    now = 1100;
    expect(shouldRender()).toBe(true);
    now = 1200;
    expect(shouldRender()).toBe(true);
  });
});
