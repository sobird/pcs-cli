const UNITS = [
  ['PB', 1024 ** 5],
  ['TB', 1024 ** 4],
  ['GB', 1024 ** 3],
  ['MB', 1024 ** 2],
  ['KB', 1024],
  ['B', 1],
] as const;

export function formatBytes(value: number, decimalPlaces = 2): string {
  if (!Number.isFinite(value)) {
    return '0B';
  }

  const magnitude = Math.abs(value);
  const unitEntry = UNITS.find(([, size]) => magnitude >= size) ?? UNITS[UNITS.length - 1];
  const [unit, size] = unitEntry;
  const formatted = (value / size).toFixed(decimalPlaces).replace(/(?:\.0*|(\.[^0]+)0+)$/u, '$1');
  return `${formatted}${unit}`;
}
