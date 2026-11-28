export function maxBigInt(...inputs: [bigint, ...bigint[]]): bigint {
  return inputs.reduce((max, current) => {
    return current > max ? current : max;
  });
}

export function compareNullableNumber<T extends number | bigint>(
  a: T | null,
  b: T | null,
  order: 'asc' | 'desc',
): -1 | 1 | 0 {
  const lowerValue = order === 'asc' ? -1 : 1;
  const higherValue = (lowerValue * -1) as -1 | 1;

  if (a === null && b === null) return 0;
  if (a === null) return lowerValue;
  if (b === null) return higherValue;

  return a < b ? lowerValue : a > b ? higherValue : 0;
}
