export type OrderField = 'name' | 'time' | 'size';

export function parseOrder(value: string | undefined): OrderField | undefined {
  if (value === undefined || value === 'name' || value === 'time' || value === 'size') {
    return value;
  }
  throw new Error(`Invalid order: ${value}. Expected one of: name, time, size`);
}

export interface IntegerOptionRange {
  min?: number;
  max?: number;
}

export function validateIntegerOption(
  name: string,
  value: number | undefined,
  range: IntegerOptionRange = {},
): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const { min, max } = range;
  const invalid = !Number.isInteger(value) || (min !== undefined && value < min) || (max !== undefined && value > max);
  if (invalid) {
    let bounds = '';
    if (min !== undefined && max !== undefined) {
      bounds = ` between ${min} and ${max}`;
    } else if (min !== undefined) {
      bounds = ` >= ${min}`;
    } else if (max !== undefined) {
      bounds = ` <= ${max}`;
    }
    throw new Error(`${name} must be an integer${bounds}`);
  }
  return value;
}
