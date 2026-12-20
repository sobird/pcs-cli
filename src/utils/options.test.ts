import { describe, expect, it } from 'bun:test';

import { parseOrder, validateIntegerOption } from './options';

describe('parseOrder', () => {
  it('accepts known order fields and undefined', () => {
    expect(parseOrder(undefined)).toBeUndefined();
    expect(parseOrder('name')).toBe('name');
    expect(parseOrder('time')).toBe('time');
    expect(parseOrder('size')).toBe('size');
  });

  it('rejects unknown order fields', () => {
    expect(() => parseOrder('date')).toThrow('Invalid order: date');
  });
});

describe('validateIntegerOption', () => {
  it('returns undefined when no value is given', () => {
    expect(validateIntegerOption('limit', undefined, { min: 1 })).toBeUndefined();
  });

  it('accepts integers within range', () => {
    expect(validateIntegerOption('limit', 10, { min: 1, max: 1000 })).toBe(10);
    expect(validateIntegerOption('start', 0, { min: 0 })).toBe(0);
  });

  it('rejects non-integers and out-of-range values with the option name', () => {
    expect(() => validateIntegerOption('page', 0, { min: 1 })).toThrow('page must be');
    expect(() => validateIntegerOption('num', 600, { min: 1, max: 500 })).toThrow('num must be');
    expect(() => validateIntegerOption('rtype', 9, { min: 0, max: 3 })).toThrow('rtype must be');
    expect(() => validateIntegerOption('limit', Number.NaN, { min: 1 })).toThrow('limit must be');
  });
});
